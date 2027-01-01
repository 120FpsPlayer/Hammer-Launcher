package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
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
    // the wardrobe (Hammer Client 3.1): clothes drawn over the skin, things on the back and the face, an aura round the player
    public static final String SHIRT = "shirt";
    public static final String PANTS = "pants";
    public static final String SHOES = "shoes";
    // … and two more places of their own: the hands (gloves, bracelets, a watch) and the neck (a scarf, a chain, a tie)
    public static final String HANDS = "hands";
    public static final String NECK = "neck";
    public static final String BACK = "back";
    public static final String FACE = "face";
    public static final String AURA = "aura";
    /**
     * The slots of the wardrobe, in the order they are drawn (what lies under comes first): one item each, worn on the
     * player's own bones – {@link Look#worn}. An older Hammer Client simply does not know them.
     */
    public static final List<String> WORN_SLOTS = List.of(PANTS, SHOES, SHIRT, HANDS, NECK, FACE, BACK, AURA);

    // „W drodze” (Hammer Client 3.0.6): what a player travels with
    /** What the game draws on the elytra they wear – a picture ({@link Elytra}), no model. */
    public static final String ELYTRA = "elytra";
    /** Round the boat they steer, on the horse they ride ({@link Rides}): models in the vehicle's own space. */
    public static final String BOAT = "boat";
    public static final String HORSE = "horse";
    /** Three more slots of {@link Look#worn}, only not drawn on the player's bones – an older Hammer Client does not know them. */
    public static final List<String> TRAVEL_SLOTS = List.of(ELYTRA, BOAT, HORSE);
    /** Every slot of {@link Look#worn}. */
    private static final List<String> WORN = both(WORN_SLOTS, TRAVEL_SLOTS);

    private static List<String> both(List<String> a, List<String> b) {
        List<String> out = new ArrayList<>(a);
        out.addAll(b);
        return List.copyOf(out);
    }

    /**
     * Which of two things lies on top where a side of one stands in the very place of a side of the other – the cuff of a suit of armour
     * and the rim of a bracer flickered (30 December): no graphics card can tell which is in front, it guesses anew for every picture.
     * One thing alone is taken care of by tools/settle.py; things worn together are drawn this many steps ({@link #LAYER_STEP}) nearer to the
     * camera, in a straight line towards it – nothing moves on the screen. The launcher's figure has the same table (js/figure3d.js).
     */
    public static final Map<String, Integer> LAYER = Map.of(PANTS, 1, SHOES, 2, SHIRT, 3, HANDS, 4, NECK, 4, BACK, 5, WINGS, 6, FACE, 1, HAT, 2, HALO, 3);
    /** One step nearer: a part of the way to the camera (the game's own trick for such things is twice as much). */
    public static final float LAYER_STEP = 1f / 8192;

    /** By how much everything about a thing of this slot is made smaller towards the camera (1: not at all). */
    public static float nearer(String slot) {
        return 1 - LAYER.getOrDefault(slot, 0) * LAYER_STEP;
    }

    /**
     * What a player wears: a cape (null = none), wings, a halo, a hat, a pet and a trail (ids, null = none), and the
     * wardrobe – slot ({@link #WORN_SLOTS}, {@link #TRAVEL_SLOTS}) → id, only the slots that hold something.
     */
    public record Look(String cape, String wings, String halo, String hat, String pet, String trail, Map<String, String> worn) {
        public static final Look NONE = new Look(null, null, null, null, null, null);

        public Look {
            worn = worn == null || worn.isEmpty() ? Map.of() : Map.copyOf(worn);
        }

        /** A look without the wardrobe. */
        public Look(String cape, String wings, String halo, String hat, String pet, String trail) {
            this(cape, wings, halo, hat, pet, trail, Map.of());
        }

        /** No wings, halo, hat, pet, trail or wardrobe (a cape may still be there). */
        public boolean bare() {
            return wings == null && halo == null && hat == null && pet == null && trail == null && worn.isEmpty();
        }

        /** The item of a wardrobe slot ({@link #WORN_SLOTS}, {@link #TRAVEL_SLOTS}), or null. */
        public String worn(String slot) {
            return worn.get(slot);
        }
    }

    /**
     * A Hammer+ trail: particles left behind a walking player. type: end_rod, flame, small_flame, heart, snowflake or
     * dust; every: once in how many ticks of walking; count: how many at a time; size and colors (0xRRGGBB, used in
     * turn): for dust only.
     */
    public record TrailParticle(String type, int every, int count, float size, int[] colors) {
    }

    public record Trail(String id, List<TrailParticle> particles, int season) {
        /** A trail that no season gave. */
        public Trail(String id, List<TrailParticle> particles) {
            this(id, particles, 0);
        }
    }

    /** Where a part hangs: on the player's head or body, or in a pet's own frame (a pet goes its own way). */
    /** Where a part hangs: the head, the body, a pet's root – or an arm (the props some emotes hold, {@link EmoteEffects#prop}). */
    public enum Bone { HEAD, BODY, PET, RIGHT_ARM, LEFT_ARM, RIGHT_LEG, LEFT_LEG, ROOT }

    /** Which arms a part is for ({@link Part#arms}): any, only the wide ones (4 pixels, „Steve”) or only the slim ones (3 pixels, „Alex”). */
    public static final int ARMS_ANY = 0;
    public static final int ARMS_WIDE = 1;
    public static final int ARMS_SLIM = 2;
    /** Where armour hides a part ({@link Part#hide}, bits): a helmet, a chestplate or an elytra, leggings, boots. */
    public static final int HIDE_HEAD = 1;
    public static final int HIDE_CHEST = 2;
    public static final int HIDE_LEGS = 4;
    public static final int HIDE_FEET = 8;
    /** Not armour: a boat's part that stands up in front of its driver's eyes – in first person it is drawn lower ({@link Item#low}). */
    public static final int HIDE_EYES = 16;

    /** The ways a part is drawn – see {@link Part#draw}. */
    public static final int SOLID = 0;
    public static final int LIT = 1;
    public static final int SOFT = 2;
    public static final int CLEAR = 3;
    public static final int DRAWS = 4;

    /** What is known of a face ({@link Part#traits}): it belongs to a closed box; another box of the same part lies right on it. */
    static final byte SHUT = 1, PRESSED = 2;

    /**
     * Does the face that begins at q[f] look away from an eye at (x, y, z) in the same space – by more than `margin`? Of a closed box
     * such a face is never seen. The eye is not known to a hair (walking rocks the picture), so a face right on the edge counts as seen.
     */
    public static boolean away(float[] q, int f, float x, float y, float z, float margin) {
        return q[f + 5] * (x - q[f]) + q[f + 6] * (y - q[f + 1]) + q[f + 7] * (z - q[f + 2]) < -margin;
    }

    public enum Anim {
        NONE,
        // wings: the inner piece at the back, and the outer pieces that hang on it and trail behind its beat
        FLAP_LEFT, FLAP_RIGHT, FOLD_LEFT, FOLD_RIGHT,
        // a halo: the ring floats (and turns), its glow breathes, sparks go round it, flames flicker on it
        BOB, GLOW, ORBIT, FLICKER,
        // hats: a pom-pom that swings behind the head's moves, a gem that glints, an ear that twitches, a light that beats
        DANGLE, GLINT, TWITCH, PULSE,
        // the wardrobe: turning round forever (a magic circle, a planet), floating up and down by itself (a lantern),
        // a see-through shell that breathes (a shield), a rotor, a wheel one sees the face of, a wheel at one's side, a
        // tail that beats from side to side
        SPIN, FLOAT, SHIMMER, ROTOR, TURN, ROLL, SWAY,
        // a pet's parts
        BODY, HEAD, TAIL, LEG_FL, LEG_FR, LEG_BL, LEG_BR, BEAT_LEFT, BEAT_RIGHT, BUZZ_LEFT, BUZZ_RIGHT, BLINK, EAR, WISP
    }

    /** One piece on a bone: quads in its own space, hung at the pivot (block units) and moved by its animation. */
    public static final class Part {
        public final Bone bone;
        public final float px;
        public final float py;
        public final float pz;
        public final Anim anim;
        /** A part that hangs on another one (a leg on the body, a wing's tip on the wing): that part's index, or -1. */
        public final int parent;
        /** Per vertex: x, y, z (blocks), u, v (0–1), normal x, y, z – four vertices per quad. */
        public final float[] quads;
        /** Where in its animation's cycle this part is (its own number: a wing's piece counted from the back, a spark's place on its round). */
        public final float phase;
        /** How fast or how far its animation goes (1 = as usual; a ring's turning speed, how far a pom-pom swings). */
        public final float rate;
        /** Drawn at full brightness and see-through, whatever its item is (a gem's glint, embers on a wing). */
        public final boolean glow;
        /** See-through but lit like its player (a slime's jelly, the glass of a helmet) – {@link #CLEAR}. */
        public final boolean clear;
        /** {@link #ARMS_ANY}, or the arms it is made for: a sleeve has one shape for wide arms and one for slim ones. */
        public final int arms;
        /**
         * Not drawn while armour is worn there ({@link #HIDE_CHEST} …, 0 = always drawn): what stands out of the
         * clothes – a hood, a collar, the toe of a shoe – would poke through the armour over it.
         */
        public final int hide;
        /**
         * For every face of {@link #quads}: it belongs to a closed box, nobody can look into it – seen from behind it need not be drawn
         * ({@link Cosmetics#away}). Null: nothing is known about any of them (tools/faces.py).
         */
        public final boolean[] shut;
        /** A glowing part without one soft pixel: as long as it is whole it is drawn cut out, which needs no sorting. */
        public final boolean firm;
        /** Every painted face, also the ones pressed against another box – seen once that one is too small to be drawn – and what is known of each. */
        final float[] all;
        final byte[] traits;
        /** How big its biggest face is (the side of a square like it, blocks), and the lists of faces that are left from further away ({@link FarLook}). */
        final float biggest;
        final float[][] far = new float[FarLook.STEPS.length][];
        final boolean[][] farShut = new boolean[FarLook.STEPS.length][];

        Part(Bone bone, float px, float py, float pz, Anim anim, int parent, float[] quads) {
            this(bone, px, py, pz, anim, parent, quads, 0, 1, false);
        }

        Part(Bone bone, float px, float py, float pz, Anim anim, int parent, float[] quads, float phase, float rate, boolean glow) {
            this(bone, px, py, pz, anim, parent, quads, phase, rate, glow, false, ARMS_ANY);
        }

        Part(Bone bone, float px, float py, float pz, Anim anim, int parent, float[] quads, float phase, float rate, boolean glow, boolean clear, int arms) {
            this(bone, px, py, pz, anim, parent, quads, phase, rate, glow, clear, arms, 0);
        }

        Part(Bone bone, float px, float py, float pz, Anim anim, int parent, float[] quads, float phase, float rate, boolean glow, boolean clear, int arms, int hide) {
            this(bone, px, py, pz, anim, parent, quads, null, false, phase, rate, glow, clear, arms, hide);
        }

        Part(Bone bone, float px, float py, float pz, Anim anim, int parent, float[] all, byte[] traits, boolean firm, float phase, float rate, boolean glow, boolean clear, int arms, int hide) {
            this.all = all;
            this.traits = traits;
            this.firm = firm && glow;
            this.clear = clear;
            this.arms = arms;
            this.hide = hide;
            this.bone = bone;
            this.px = px;
            this.py = py;
            this.pz = pz;
            this.anim = anim;
            this.parent = parent;
            this.quads = FarLook.shorter(all, traits, 0);
            this.shut = FarLook.shut(all, traits, 0);
            this.biggest = FarLook.biggest(all);
            this.phase = phase;
            this.rate = rate;
            this.glow = glow;
        }

        public int vertices() {
            return quads.length / STRIDE;
        }

        /** It never moves on its bone, and its corners are counted from there. */
        boolean still() {
            return bone != Bone.PET && anim == Anim.NONE && parent < 0 && px == 0 && py == 0 && pz == 0;
        }

        /** Drawn in the same way, at the same times, on the same bone. */
        boolean like(Part o) {
            return bone == o.bone && glow == o.glow && clear == o.clear && arms == o.arms && hide == o.hide;
        }

        /** Hangs at the same place, moves the same way: the two can be one. */
        boolean beside(Part o) {
            return like(o) && bone != Bone.PET && parent < 0 && o.parent < 0 && anim == o.anim && px == o.px && py == o.py && pz == o.pz && phase == o.phase && rate == o.rate;
        }

        /**
         * How the game draws this part: {@link #SOLID} cut out of the texture and lit like its player; {@link #LIT} at
         * full brightness, see-through and written into the depth (a halo's ring, a flame, a ghost) – so nothing
         * drawn behind it later, such as a sky of the Niebo module, paints over it; {@link #SOFT} only light laid over
         * what is already there (the breath under a halo, a gem's glint, a lamp), which fades to nothing.
         */
        public int draw() {
            if (clear) return CLEAR;
            return !glow ? SOLID : anim == Anim.GLOW || anim == Anim.GLINT || anim == Anim.PULSE ? SOFT : LIT;
        }

        /** {@link #draw} as it is set up: a glowing part with no soft pixel that is not fading just now (its colour) is cut out like a solid one. */
        public int drawn(int draw, int color) {
            return draw == LIT && firm && color >>> 24 == 255 ? SOLID : draw;
        }

        /** Is this part for a model with such arms (slim: 3 pixels wide)? */
        public boolean fits(boolean slim) {
            return arms == ARMS_ANY || (arms == ARMS_SLIM) == slim;
        }
    }

    /** One cosmetic: its slot (wings / halo / hat), its texture (hammerclient:textures/cosmetics/&lt;file&gt;.png) and parts. */
    public static final class Item {
        public final String id;
        public final String slot;
        /** The name of its texture: the id – or, for a season's thing, &lt;slot&gt;_&lt;id&gt; (an id belongs to its slot: „s1phoenix” are wings and a pet). */
        public final String file;
        /** The season it comes from („Sezon”), 0 = none: such a thing is never offered, only shown to who has it. */
        public final int season;
        /** Light that moves in its texture: so many pictures (the first one &lt;file&gt;.png, the others &lt;file&gt;_f1.png …), so many a second; 1 = a still one. */
        public final int frames;
        public final int fps;
        /** Drawn at full brightness and see-through where the texture is (the halo's glow). */
        public final boolean glow;
        public final List<Part> parts;
        /** A pet that walks on the ground (the fox); the others fly. */
        public final boolean walks;
        /** How a flying pet keeps above its player's feet (blocks). */
        public final float hover;
        /** How wings move (never null: plain wings when the file says nothing). */
        public final WingStyle wing;
        /** How a walking pet goes: "trot" (four legs), "waddle" (a penguin), "hop" (a slime), "crawl" (a turtle). */
        public final String gait;
        /** How much lower its driver sees what stands in front of their eyes ({@link #HIDE_EYES}; blocks). */
        public final float low;

        /** How many pieces that hang at places of their own it was built of (what never moves is joined into one part: {@link #parts} is shorter). */
        public int pieces;
        /** {@link Cosmetics#nearer} of its slot. */
        public final float nearer;
        /** The highest and the lowest point (blocks on its bone, y grows downwards) – of what always shows. */
        public final float top;
        public final float bottom;

        Item(String id, String slot, boolean glow, List<Part> parts, boolean walks, float hover) {
            this(id, slot, glow, parts, walks, hover, WingStyle.PLAIN);
        }

        Item(String id, String slot, boolean glow, List<Part> parts, boolean walks, float hover, WingStyle wing) {
            this(id, slot, glow, parts, walks, hover, wing, "trot");
        }

        Item(String id, String slot, boolean glow, List<Part> parts, boolean walks, float hover, WingStyle wing, String gait) {
            this(id, slot, glow, parts, walks, hover, wing, gait, id, 0, 1, 0, 0);
        }

        Item(String id, String slot, boolean glow, List<Part> parts, boolean walks, float hover, WingStyle wing, String gait, String file, int season, int frames, int fps, float low) {
            this.low = low;
            this.nearer = Cosmetics.nearer(slot);
            this.pieces = parts.size();
            this.file = file;
            this.season = season;
            this.frames = frames;
            this.fps = fps;
            this.gait = gait == null ? "trot" : gait;
            this.id = id;
            this.slot = slot;
            this.glow = glow;
            this.parts = parts;
            this.walks = walks;
            this.hover = hover;
            this.wing = wing;
            float t = Float.MAX_VALUE;
            float b = -Float.MAX_VALUE;
            for (Part p : parts) {
                // sparks, glints and the glow come and go: they do not count for the height
                if (p.anim == Anim.ORBIT || p.anim == Anim.GLINT || p.anim == Anim.GLOW || p.anim == Anim.FLICKER || p.anim == Anim.BLINK || p.anim == Anim.SHIMMER) continue;
                for (int i = 1; i < p.quads.length; i += STRIDE) {
                    t = Math.min(t, p.py + p.quads[i]);
                    b = Math.max(b, p.py + p.quads[i]);
                }
            }
            top = parts.isEmpty() ? 0 : t;
            bottom = parts.isEmpty() ? 0 : b;
        }

        public String texture() {
            return texture(0);
        }

        /** The texture of one picture of a moving one (0 … {@link #frames} − 1). */
        public String texture(int frame) {
            return "textures/cosmetics/" + file + (frame > 0 ? "_f" + frame : "") + ".png";
        }

        /** The picture to show at this moment (the same for everybody). */
        public int frameAt(long millis) {
            return frames > 1 ? (int) (millis * fps / 1000 % frames) : 0;
        }
    }

    /**
     * How a pair of wings moves (an item's "wing" in cosmetics.json; angles in degrees). rest / spread: how far they
     * are swept back standing and in the air; idle / beat: how far a beat goes standing and in the air; tempo: beats
     * faster (above 1) or slower than plain wings; lag: how far each outer piece trails behind the one before it
     * (radians of the beat) and curl: how much it bends for that; lift: how much of the beat also goes up and down;
     * shape: 0 an even beat, 1 a heavy one (slow up, hard down), 2 a flutter that rests open now and then; shiver: a
     * fast tremble; tuck: how much further back they fold when the player sneaks.
     */
    public record WingStyle(float rest, float spread, float idle, float beat, float tempo, float lag, float curl, float lift, int shape, float shiver, float tuck) {
        static final WingStyle PLAIN = new WingStyle(24, 8, 5, 26, 1, 0.55f, 1.2f, 0.5f, 0, 0, 26);
    }

    /**
     * How a player moves, as their cosmetics feel it – kept per player and moved on once a frame ({@link #advance}):
     * in the air or sneaking (eased), how fast they walk, where the wings are in their beat (so the beat can speed up
     * without a jump) and how far the things that hang (a pom-pom, a tassel) have swung behind the head.
     */
    public static final class Motion {
        /** The player's age in ticks, with the partial tick. */
        public float ticks;
        /** 0 on the ground … 1 flying, falling or jumping. */
        public float flight;
        /** 0 … 1 sneaking. */
        public float sneak;
        /** 0 standing … 1 sprinting. */
        public float speed;
        /** The wings' beat (radians, ever growing). */
        public double beat;
        /** What hangs has swung this far (radians): forwards / backwards and to a side. */
        public float swingX;
        public float swingZ;
        private float vx;
        private float vz;
        private float last = -1;
        private float yaw;
        private double y;
        private float rise;

        /**
         * One frame on. ticks: the player's age with the partial tick; air: flying, falling or jumping; step: how far
         * they went sideways in the last tick (blocks); yaw: where the head looks (degrees); y: how high they are.
         */
        public void advance(float ticks, boolean air, boolean sneaking, double step, float yaw, double y) {
            float dt = ticks - last;
            float pace = (float) Math.max(0, Math.min(1, step / 0.26));
            if (last < 0 || dt < 0 || dt > 40) {
                // the first time, or back in view after a while: nothing to ease from
                flight = air ? 1 : 0;
                sneak = sneaking ? 1 : 0;
                speed = pace;
                swingX = swingZ = vx = vz = rise = 0;
                this.yaw = yaw;
                this.y = y;
                dt = 0;
            }
            this.ticks = ticks;
            last = ticks;
            // (drawn a second time in the same frame – the figure in the inventory, turned to the mouse – nothing moves on)
            if (dt > 0) {
                flight += ((air ? 1 : 0) - flight) * Math.min(1, dt * 0.16f);
                sneak += ((sneaking ? 1 : 0) - sneak) * Math.min(1, dt * 0.3f);
                speed += (pace - speed) * Math.min(1, dt * 0.2f);
                // slow breaths standing, faster running, fast in the air
                beat += dt * TAU / (58 - 47 * Math.max(flight, 0.45f * speed));
                // what hangs lags behind: turning the head throws it sideways, going up leaves it below, and a spring
                // (stepped a little at a time, so a slow frame cannot blow it up) swings it back and past
                float turned = (yaw - this.yaw) % 360;
                if (turned > 180) turned -= 360;
                if (turned < -180) turned += 360;
                float up = (float) (y - this.y) / dt;
                rise += (up - rise) * Math.min(1, dt * 0.6f);
                float toZ = Math.max(-0.7f, Math.min(0.7f, -turned / dt * 0.028f));
                float toX = Math.max(-0.7f, Math.min(0.7f, rise * 1.1f)) - 0.12f * speed + 0.1f * speed * (float) Math.sin(ticks * 0.66);
                for (float left = Math.min(dt, 6); left > 0; left -= 0.5f) {
                    float h = Math.min(left, 0.5f);
                    vx += (0.1f * (toX - swingX) - 0.13f * vx) * h;
                    vz += (0.1f * (toZ - swingZ) - 0.13f * vz) * h;
                    swingX += vx * h;
                    swingZ += vz * h;
                }
                swingX = Math.max(-0.9f, Math.min(0.9f, swingX));
                swingZ = Math.max(-0.9f, Math.min(0.9f, swingZ));
                this.yaw = yaw;
                this.y = y;
            }
        }
    }

    /** A moving cape: its texture is a strip of `frames` cape pictures, one under the other, shown `fps` per second. */
    public record MovingCape(String id, int frames, int fps, String fallback) {
        /** The frame to show at this moment (the same for everybody, so all players' capes move together). */
        public int frameAt(long millis) {
            return (int) ((millis * fps / 1000) % frames);
        }
    }

    /**
     * A look of the elytra: its picture (textures/elytra/&lt;id&gt;.png) holds only the piece of the game's texture an elytra reads,
     * a strip of `frames` of them, shown `fps` per second (tools/gen_elytra.py).
     */
    public record Elytra(String id, int frames, int fps) {
        /** Where that piece lies in the game's texture of 64 × 32: x, y, width, height. */
        public static final int X = 22, Y = 0, W = 24, H = 22;

        public int frameAt(long millis) {
            return frames > 1 ? (int) ((millis * fps / 1000) % frames) : 0;
        }
    }

    public static final int STRIDE = 8;
    private static final double TAU = 2 * Math.PI;
    private static final String FILE = "/assets/hammerclient/cosmetics.json";

    private static volatile Catalog catalog;

    /** items: by slot + '/' + id; byId: the same by the id alone (the first one of an id that two slots have). */
    private record Catalog(Map<String, Item> items, Map<String, Item> byId, Map<String, MovingCape> capes, Map<String, Trail> trails) {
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
            return parse(pl.hammershop.client.core.Json.parse(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject());
        } catch (Exception e) {
            Log.warn("Nie udało się wczytać dodatków (cosmetics.json)", e);
            return new Catalog(Map.of(), Map.of(), Map.of(), Map.of());
        }
    }

    private static volatile Map<String, Elytra> elytras;

    /** The look of the elytra with this id, or null. */
    public static Elytra elytra(String id) {
        return id == null ? null : elytras().get(id);
    }

    /** Every look of the elytra, in the order of the file. */
    public static Map<String, Elytra> elytras() {
        Map<String, Elytra> all = elytras;
        if (all != null) return all;
        Map<String, Elytra> out = new LinkedHashMap<>();
        try (InputStream in = Cosmetics.class.getResourceAsStream("/assets/hammerclient/elytra.json")) {
            if (in == null) throw new IllegalStateException("brak elytra.json");
            for (JsonElement e : pl.hammershop.client.core.Json.parse(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject().getAsJsonArray("elytra")) {
                JsonObject o = e.getAsJsonObject();
                String id = o.get("id").getAsString();
                out.put(id, new Elytra(id, Math.max(1, Math.min(32, (int) number(o, "frames", 1))), Math.max(1, Math.min(30, (int) number(o, "fps", 8)))));
            }
        } catch (Exception e) {
            Log.warn("Nie udało się wczytać wyglądów elytry", e);
        }
        return elytras = Collections.unmodifiableMap(out);
    }

    /** The cosmetic with this id, or null – where the slot is known, {@link #item(String, String)} is the one to ask: an id belongs to its slot. */
    public static Item item(String id) {
        return id == null ? null : catalog().byId.get(id);
    }

    /** The cosmetic of this slot with this id, or null. */
    public static Item item(String slot, String id) {
        return id == null ? null : catalog().items.get(slot + '/' + id);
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

    /**
     * What a thing is called, from the language files: "cosmetic.&lt;id&gt;"; a season's by its slot too ("cosmetic.pet_s1phoenix"),
     * because its id stands in several.
     */
    public static String called(String slot, String id) {
        Item item = item(slot, id);
        Trail trail = item == null && TRAIL.equals(slot) ? trail(id) : null;
        return Hammer.t("cosmetic." + (item != null ? item.file : trail != null && trail.season > 0 ? TRAIL + "_" + id : id));
    }

    /** An id of a cosmetic of this slot – anything else is null. */
    public static String valid(String slot, String id) {
        if (TRAIL.equals(slot)) return trail(id) != null ? id : null;
        if (ELYTRA.equals(slot)) return elytra(id) != null ? id : null;
        return item(slot, id) != null ? id : null;
    }

    /**
     * Your own cosmetics (from the launcher): each one Hammer+ covers while it is active (the launcher's "plusSet" – all
     * of them from an older launcher), and each one the launcher says the player owns ("unlocked": bought in the shop or
     * unlocked with a code). The cape is left to {@link Capes#own}.
     */
    public static Look own(Config c) {
        return own(c, Hammer.plus());
    }

    static Look own(Config c, boolean plus) {
        if (c == null) return Look.NONE;
        Map<String, String> worn = new LinkedHashMap<>();
        for (String slot : WORN) {
            String id = mine(c, slot, c.worn.get(slot), plus);
            if (id != null) worn.put(slot, id);
        }
        return new Look(null, mine(c, WINGS, c.wings, plus), mine(c, HALO, c.halo, plus), mine(c, HAT, c.hat, plus), mine(c, PET, c.pet, plus), mine(c, TRAIL, c.trail, plus), worn);
    }

    /**
     * The wardrobe of a look in JSON ({"shirt": "hoodie", "pants": …}): slot → id for every slot of
     * {@link #WORN_SLOTS} and {@link #TRAVEL_SLOTS} that holds an item this client knows; the rest is left out.
     */
    public static Map<String, String> wornOf(JsonObject o) {
        Map<String, String> worn = new LinkedHashMap<>();
        if (o == null) return worn;
        for (String slot : WORN) {
            String id = valid(slot, text(o, slot));
            if (id != null) worn.put(slot, id);
        }
        return worn;
    }

    /** A cosmetic of this slot the player may wear: covered by a running Hammer+, or owned. */
    private static String mine(Config c, String slot, String id, boolean plus) {
        String v = valid(slot, id);
        return v != null && c.mayUse(plus, slot, v) ? v : null;
    }

    /**
     * Which halo `{"halo": true, "haloStyle": "halofire"}` means: the style when this client knows it, else the golden
     * one (a style from a newer version); null without a halo. Older launchers and the website say only "halo": true.
     */
    public static String haloOf(JsonObject o) {
        if (!(o.get(HALO) instanceof JsonPrimitive h && h.isBoolean() && h.getAsBoolean())) return null;
        String style = valid(HALO, text(o, "haloStyle"));
        return style != null ? style : valid(HALO, HALO);
    }

    /**
     * What the shop's server says one player wears: {"cape":…, "capeDesign":…, "wings":…, "halo":true, "haloStyle":…,
     * "hat":…, "pet":…, "trail":…, "shirt":…, "pants":…, "shoes":…, "hands":…, "neck":…, "back":…, "face":…, "aura":…, "elytra":…, "boat":…, "horse":…} – unknown ids are dropped. A designed cape is "cape": "design" with its code in "capeDesign"; an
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
        return new Look(cape, valid(WINGS, text(o, "wings")), haloOf(o), valid(HAT, text(o, "hat")), valid(PET, text(o, "pet")), valid(TRAIL, text(o, "trail")), wornOf(o));
    }

    private static String text(JsonObject o, String key) {
        JsonElement v = o.get(key);
        return v != null && v.isJsonPrimitive() && v.getAsJsonPrimitive().isString() ? v.getAsString() : null;
    }

    /** How far the golden halo goes up to float above this hat – see {@link #haloLift(Item, Item)}. */
    public static float haloLift(Item hat) {
        return haloLift(item(HALO), hat);
    }

    /**
     * How far a halo goes up (blocks, negative = up) to float a pixel and a half above this hat; 0 = it is high enough – or it is one
     * that stands behind the head like a sun (it reaches down past the middle of it) and stays there.
     */
    public static float haloLift(Item halo, Item hat) {
        if (hat == null || halo == null || halo.bottom > -4f / 16) return 0;
        return Math.min(0, hat.top - 1.5f / 16 - halo.bottom);
    }

    /** Of a hat and what is on the face the one that stands higher (the ears of a fox mask, an oni's horns) – a halo and the name go over it. */
    public static Item higher(Item hat, Item face) {
        return hat == null || face != null && face.top < hat.top ? face : hat;
    }

    /** How high a hat and the halo over it reach above the neck (blocks of the model, 0 without them) – what hangs over the head starts there. */
    public static float peak(Item hat, Item halo) {
        float up = hat == null ? 0 : -hat.top;
        return halo == null ? up : Math.max(up, -(halo.top + haloLift(halo, hat)));
    }

    /**
     * How far the game's name tag goes up (blocks) so that it hangs over a hat and a halo that reach this high ({@link #peak}),
     * not in them: 0 when they end under it. The tag's lower edge is 0.644 blocks over the neck, the model is drawn at 15/16.
     */
    public static float nameLift(float peak) {
        return Math.max(0, peak * 0.9375f + 0.05f - 0.644f);
    }

    // ───────────── animation ─────────────

    /** How many numbers {@link #animate} and {@link #animatePet} fill. */
    public static final int MOVE = 8;

    /**
     * Moves a part for this moment: out = {dx, dy, dz (blocks, on top of the pivot), rx, ry, rz (radians, applied z,
     * then y, then x), size (1 = as built), alpha (1 = solid; 0 = not there at this moment)}. For a part with a
     * parent the move is in the parent's frame.
     */
    public static void animate(Item item, Part p, Motion m, float[] out) {
        out[0] = out[1] = out[2] = out[3] = out[4] = out[5] = 0;
        out[6] = out[7] = 1;
        float t = m.ticks;
        switch (p.anim) {
            case FLAP_LEFT, FLAP_RIGHT, FOLD_LEFT, FOLD_RIGHT -> {
                WingStyle w = item.wing;
                boolean left = p.anim == Anim.FLAP_LEFT || p.anim == Anim.FOLD_LEFT;
                boolean root = p.anim == Anim.FLAP_LEFT || p.anim == Anim.FLAP_RIGHT;
                float sign = left ? 1 : -1;
                float f = Math.max(0, Math.min(1, m.flight));
                float run = m.speed * (1 - f);
                float seg = root ? 0 : Math.max(1, p.phase);
                double phase = m.beat * w.tempo;
                // how far a beat goes: little breaths standing, wide in the air, held in while sneaking
                double amp = (lerp(w.idle, w.beat, f) + 3 * run) * (1 - 0.6 * m.sneak);
                double here = wave(phase - w.lag * seg, w.shape);
                double lift = wave(phase - w.lag * seg - 0.7, w.shape);
                double shiver = w.shiver == 0 ? 0 : w.shiver * Math.sin(t * 1.7 + seg * 2.3 + (left ? 0 : 1.9)) * (0.5 + 0.5 * Math.sin(t * 0.23 + seg));
                if (root) {
                    // swept back at rest, open in the air, streaming back at a run and folded away while sneaking –
                    // and never beating further forward than the back it grows from (it would go through the arms)
                    double sweep = Math.max(lerp(w.rest, w.spread, f) + w.tuck * m.sneak + 9 * run, amp - 3);
                    out[4] = (float) Math.toRadians(-(sweep - amp * here + shiver) * sign);
                    out[5] = (float) Math.toRadians(-(7 + 5 * f - 5 * m.sneak + w.lift * amp * lift) * sign);
                    out[3] = (float) Math.toRadians(4 * m.sneak - 3 * run);
                } else {
                    // an outer piece trails behind the piece before it: bent back on the way forward, flung out on
                    // the way back; curled round the back a little at rest and more while sneaking
                    double before = wave(phase - w.lag * (seg - 1), w.shape);
                    double liftBefore = wave(phase - w.lag * (seg - 1) - 0.7, w.shape);
                    double curl = lerp(7, 2, f) + 15 * m.sneak + 4 * run;
                    out[4] = (float) Math.toRadians(-(curl - w.curl * amp * (here - before) + shiver) * sign);
                    out[5] = (float) Math.toRadians(-(0.5 * w.curl * w.lift * amp * (lift - liftBefore)) * sign);
                }
            }
            case BOB -> {
                // floats up and down; a ring with a rate also turns slowly and tips a little, like a spun coin
                out[1] = bob(t);
                if (p.rate != 1 || p.phase != 0) {
                    out[4] = (float) (t * TAU / 220 * p.rate + p.phase);
                    out[3] = (float) (Math.sin(t * TAU / 97) * 0.035);
                    out[5] = (float) (Math.cos(t * TAU / 131) * 0.035);
                }
            }
            case GLOW -> {
                // the light under a halo breathes: a little bigger and brighter, then back
                out[1] = bob(t);
                double breath = Math.sin(t * TAU / 46 + p.phase);
                out[6] = (float) (1 + 0.07 * breath);
                out[7] = (float) (0.8 + 0.2 * breath);
            }
            case ORBIT -> {
                // a spark going round the head – as far from its middle as the part's pivot is – rising and sinking,
                // twinkling
                double round = t * TAU / 110 * p.rate + p.phase;
                double far = Math.sqrt(p.px * p.px + p.pz * p.pz);
                out[0] = (float) (Math.sin(round) * far) - p.px;
                out[2] = (float) (Math.cos(round) * far) - p.pz;
                out[1] = bob(t) + (float) (Math.sin(t * TAU / 37 + p.phase * 2) * 0.9 / 16);
                out[4] = (float) round;
                double twinkle = Math.sin(t * TAU / 17 + p.phase * 3);
                out[6] = (float) (0.75 + 0.35 * twinkle);
                out[7] = (float) (0.7 + 0.3 * twinkle);
            }
            case FLICKER -> {
                // a little flame: it jumps, never the same twice
                double n = Math.sin(t * 0.9 + p.phase) * 0.5 + Math.sin(t * 1.63 + p.phase * 1.7) * 0.3 + Math.sin(t * 2.71 + p.phase * 0.6) * 0.2;
                out[6] = (float) (0.85 + 0.3 * n);
                out[7] = (float) Math.max(0.35, Math.min(1, 0.8 + 0.35 * n));
            }
            case DANGLE -> {
                // hangs and swings: behind the head's moves, and a little by itself
                out[3] = (float) ((m.swingX + 0.05 * Math.sin(t * 0.071 + p.phase)) * p.rate);
                out[5] = (float) ((m.swingZ + 0.04 * Math.sin(t * 0.053 + p.phase + 1)) * p.rate);
            }
            case GLINT -> {
                // a glint: nothing most of the time, then a star that opens, turns and is gone
                double g = Math.sin(t * TAU / (64 * p.rate) + p.phase);
                float k = g < 0.84 ? 0 : (float) ((g - 0.84) / 0.16);
                out[6] = 0.3f + 0.9f * k;
                out[7] = k;
                out[5] = (float) (t * 0.12);
            }
            case TWITCH -> {
                // an ear: still, then a quick flick or two
                double u = (t + p.phase * 37) % (83 * p.rate);
                double flick = u < 9 ? Math.sin(u / 9 * Math.PI * 2) * (1 - u / 9) : 0;
                out[5] = (float) (flick * 0.3 * (p.phase % 2 == 0 ? 1 : -1));
                out[3] = (float) (Math.abs(flick) * 0.12 + m.swingX * 0.3);
            }
            case PULSE -> {
                // a light beating like music: up on the beat, falling off between
                double u = ((t + p.phase) % 10) / 10;
                out[7] = (float) (0.45 + 0.55 * Math.exp(-3.5 * u));
            }
            default -> shared(p, t, out);
        }
        // what stands on the ground (an aura) stays on it: the game sets a sneaking player's whole model lower
        if (p.bone == Bone.ROOT && p.parent < 0) out[1] -= m.sneak * SNEAK_DROP;
    }

    /** How far the game lowers the model of a sneaking player (blocks). */
    static final float SNEAK_DROP = 2f / 16;

    /**
     * What a part does by itself, worn or on a pet: SPIN – round and round its own upright axis (a round in 11 s at
     * rate 1; below 0 the other way); FLOAT – up and down by itself and tipping a little (rate: how far); SHIMMER – a
     * see-through shell that breathes; ROTOR – a propeller (upright axis, like SPIN); TURN – a wheel that looks forwards or
     * backwards, round the axis that runs through its face; ROLL – one at the side of an arm or a boot (both: a round in
     * 5.5 s at rate 1); SWAY – a fish's tail, from side to side. False: not one of these.
     */
    private static boolean shared(Part p, float t, float[] out) {
        switch (p.anim) {
            case SPIN -> out[4] = (float) (t * TAU / 220 * p.rate + p.phase);
            case FLOAT -> {
                out[1] = (float) (Math.sin(t * TAU / 71 + p.phase) * 1.3 / 16 * p.rate);
                out[5] = (float) (Math.sin(t * TAU / 113 + p.phase * 1.7) * 0.07 * p.rate);
                out[3] = (float) (Math.cos(t * TAU / 97 + p.phase) * 0.05 * p.rate);
            }
            case SHIMMER -> {
                double breath = Math.sin(t * TAU / 52 + p.phase);
                out[6] = (float) (1 + 0.025 * breath);
                out[7] = (float) (0.62 + 0.3 * breath * p.rate);
                out[4] = (float) (t * TAU / 400 * p.rate);
            }
            case ROTOR -> out[4] = (float) (t * 1.9 * p.rate + p.phase);
            case TURN -> out[5] = (float) (t * TAU / 110 * p.rate + p.phase);
            case ROLL -> out[3] = (float) (t * TAU / 110 * p.rate + p.phase);
            case SWAY -> out[4] = (float) (Math.sin(t * TAU / 24 * p.rate + p.phase) * 0.45);
            case FLICKER -> {
                double n = Math.sin(t * 0.9 + p.phase) * 0.5 + Math.sin(t * 1.63 + p.phase * 1.7) * 0.3 + Math.sin(t * 2.71 + p.phase * 0.6) * 0.2;
                out[6] = (float) (0.85 + 0.3 * n);
                out[7] = (float) Math.max(0.35, Math.min(1, 0.8 + 0.35 * n));
            }
            case PULSE -> {
                double u = ((t + p.phase) % 10) / 10;
                out[7] = (float) (0.45 + 0.55 * Math.exp(-3.5 * u));
            }
            case GLINT -> {
                double g = Math.sin(t * TAU / (64 * p.rate) + p.phase);
                float k = g < 0.84 ? 0 : (float) ((g - 0.84) / 0.16);
                out[6] = 0.3f + 0.9f * k;
                out[7] = k;
                out[5] = (float) (t * 0.12);
            }
            default -> {
                return false;
            }
        }
        return true;
    }

    /** A halo floating: up and down a little under a pixel. */
    private static float bob(float ticks) {
        return (float) (Math.sin(ticks * TAU / 64) * 0.7 / 16);
    }

    /** One beat of a wing, -1 … 1, in the shape of its {@link WingStyle}. */
    private static double wave(double phase, int shape) {
        switch (shape) {
            case 1:
                // heavy: it rises slowly and comes down hard
                return Math.sin(phase + 0.55 * Math.sin(phase));
            case 2: {
                // a flutter: a few quick beats, then held open for a moment
                double rest = Math.max(0, Math.min(1, 0.4 + 1.5 * Math.sin(phase / 3.5)));
                return Math.sin(phase) * rest + 0.6 * (1 - rest);
            }
            default:
                return Math.sin(phase);
        }
    }

    /**
     * The matrix (column after column, like JOML's) of part `index` of a worn item on its bone for this moment: its
     * pivot and animation, on top of the part it hangs on. lift: the whole item this much higher (blocks, negative =
     * up: a halo over a hat). scratch: {@link #MOVE} floats – afterwards scratch[7] is how solid the part is. False:
     * the part is not there at this moment (a glint between two glints) and nothing was worked out.
     */
    public static boolean wornMatrix(Item item, int index, Motion m, float lift, float[] out, float[] scratch) {
        Part p = item.parts.get(index);
        float px = p.px;
        float py = p.py + lift;
        float pz = p.pz;
        if (p.parent >= 0 && p.parent < index) {
            int known = Joints.known(item, m, p.parent, out);
            if (known == Joints.GONE) return false;
            if (known == Joints.UNKNOWN && !Joints.keep(item, m, p.parent, wornMatrix(item, p.parent, m, lift, out, scratch), out)) return false;
            Part q = item.parts.get(p.parent);
            px -= q.px;
            py -= q.py + lift;
            pz -= q.pz;
        } else identity(out);
        animate(item, p, m, scratch);
        if (scratch[7] <= 0.004f || scratch[6] <= 0.004f) return false;
        translate(out, px + scratch[0], py + scratch[1], pz + scratch[2]);
        rotate(out, scratch[3], scratch[4], scratch[5]);
        if (scratch[6] != 1) scale(out, scratch[6]);
        return true;
    }

    /**
     * Where the parts are that others hang on, while one thing is drawn ({@link #begin} … {@link #end}): a wing of six pieces worked out its first
     * one six times, its second five times – with every frame. Only on the render thread, as all drawing.
     */
    private static final class Joints {
        static final int UNKNOWN = 0, THERE = 1, GONE = 2;
        private static Item item;
        private static Object moment;
        private static float[][] at = new float[0][];
        private static byte[] state = new byte[0];

        static int known(Item i, Object m, int part, float[] out) {
            if (item != i || moment != m) return UNKNOWN;
            if (state[part] == THERE) System.arraycopy(at[part], 0, out, 0, 16);
            return state[part];
        }

        static boolean keep(Item i, Object m, int part, boolean there, float[] matrix) {
            if (item == i && moment == m) {
                state[part] = (byte) (there ? THERE : GONE);
                if (there) System.arraycopy(matrix, 0, at[part], 0, 16);
            }
            return there;
        }
    }

    /** This thing is drawn now, as it stands at this moment (a {@link Motion} or a {@link Pets.View} that does not change until {@link #end}). */
    public static void begin(Item item, Object moment) {
        int n = item.parts.size();
        if (Joints.state.length < n) {
            Joints.state = new byte[n + 16];
            Joints.at = new float[n + 16][16];
        } else java.util.Arrays.fill(Joints.state, 0, n, (byte) 0);
        Joints.item = item;
        Joints.moment = moment;
    }

    public static void end() {
        Joints.item = null;
        Joints.moment = null;
    }

    /** Turns a finished matrix round the figure's own middle by `angle` (radians): what stands on the ground in an emote played together. */
    public static void turned(float[] m, float angle) {
        float c = (float) Math.cos(angle), s = (float) Math.sin(angle);
        for (int col = 0; col < 16; col += 4) {
            float x = m[col], z = m[col + 2];
            m[col] = c * x + s * z;
            m[col + 2] = -s * x + c * z;
        }
    }

    // ───────────── pets ─────────────

    /**
     * Moves a pet's part for this moment, like {@link #animate} (out: dx, dy, dz in blocks, rx, ry, rz in radians, on
     * top of the part's joint – for a part with a parent, in the parent's frame). The fox trots (the diagonal legs
     * together, the body bobbing, the tail up and wagging fast), tucks its legs up in a jump, paddles in water and sits
     * down with its hind legs folded; a flyer leans into fast flight with its legs trailing and its wings beating faster.
     */
    public static void animatePet(Item item, Part p, Pets.View v, float[] out) {
        out[0] = out[1] = out[2] = out[3] = out[4] = out[5] = 0;
        out[6] = out[7] = 1;
        float t = v.ticks;
        // a light, a little flame, a rotor: the same as on a player
        if (shared(p, t, out)) return;
        // what every kind of pet does alike: blinking, an ear's flick, a wisp swaying; a part on a tail or a wing trails behind it
        Part on = p.parent >= 0 && p.parent < item.parts.size() ? item.parts.get(p.parent) : null;
        switch (p.anim) {
            case BLINK -> {
                // the lids close for three ticks every few seconds – never quite regularly, and now and then twice
                double u = (t + p.phase) % 97;
                double w = (t + p.phase) % 233;
                boolean shut = u < 3 || (w > 120 && w < 123) || (w > 127 && w < 129.5);
                out[7] = shut ? 1 : 0;
                return;
            }
            case EAR -> {
                double u = (t + p.phase * 41) % (109 * p.rate);
                double flick = u < 8 ? Math.sin(u / 8 * Math.PI * 2) * (1 - u / 8) : 0;
                out[5] = (float) (flick * 0.38 * (p.phase % 2 == 0 ? 1 : -1));
                out[3] = (float) (-0.1 * v.amount + Math.abs(flick) * 0.1 - 0.12 * v.sit * Math.sin(t * TAU / 160));
                return;
            }
            case WISP -> {
                // a ghost's ragged hem (and its little arms): swaying, streaming back in flight
                out[3] = (float) (Math.sin(t * TAU / 34 + p.phase) * 0.22 * p.rate + 0.5 * v.amount);
                out[5] = (float) (Math.sin(t * TAU / 47 + p.phase * 1.7) * 0.16 * p.rate);
                // a jellyfish swims with its bell: the arms are thrown back a moment after every stroke
                if ("s3jelly".equals(item.id)) out[3] += 0.34f * p.rate * bell(t - 5 - 3 * p.rate, v.amount);
                return;
            }
            case TAIL -> {
                if (on != null && on.anim == Anim.TAIL) {
                    // the end of a tail: the same wag, a moment later and a little further
                    double period = item.walks ? 22 - 13 * v.amount : 32 - 14 * v.amount;
                    out[4] = (float) (Math.sin((t - 3.2) * TAU / period) * (0.26 + 0.14 * v.amount) * (1 - 0.6 * v.sit));
                    out[3] = (float) (0.1 * Math.sin((t - 3.2) * TAU / (period * 2)) + (item.walks ? 0.18 * v.sit : -0.1 * v.amount));
                    return;
                }
            }
            case BEAT_LEFT, BEAT_RIGHT -> {
                if (on != null && (on.anim == Anim.BEAT_LEFT || on.anim == Anim.BEAT_RIGHT)) {
                    // the tip of a wing: it trails behind the beat
                    float sign = p.anim == Anim.BEAT_LEFT ? 1 : -1;
                    out[5] = (float) Math.toRadians((6 + (20 + 10 * v.amount) * (Math.sin(v.flap - 0.9) - Math.sin(v.flap))) * -sign);
                    return;
                }
            }
            default -> {
            }
        }
        float a = v.amount;
        // looking round now and then while standing still: a slow turn left and right, a nod
        double lookYaw = (0.42 * Math.sin(t * TAU / 150) + 0.16 * Math.sin(t * TAU / 41)) * v.look;
        double lookPitch = 0.13 * Math.sin(t * TAU / 97) * v.look;
        if (item.walks && !"trot".equals(item.gait)) {
            gait(item, p, v, out, lookYaw, lookPitch);
            return;
        }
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
                    case "s1phoenix" -> {
                        // thrown up a little by every beat of its big wings, its breast into the wind
                        out[1] += (float) (-Math.sin(v.flap) * 0.03);
                        out[5] = (float) (Math.sin(t * TAU / 64) * 0.05);
                        out[4] = (float) lookYaw * 0.4f;
                        out[3] = v.lean * 0.8f - 0.12f * (1 - a);
                    }
                    case "s3jelly" -> {
                        // the stroke of its bell lifts it; then it sinks slowly until the next one
                        float b = bell(t, a);
                        out[1] -= 0.085f * b;
                        out[6] = 1 - 0.07f * bell(t + 4, a) + 0.03f * b;
                        out[5] = (float) (Math.sin(t * TAU / 91) * 0.1 * (1 - a));
                        out[4] = (float) (lookYaw + Math.sin(t * TAU / 173) * 0.3 * (1 - a));
                        out[3] = v.lean * 1.1f + (float) lookPitch * 0.6f;
                    }
                    default -> {
                        if ("hover".equals(item.gait)) {
                            // a little machine: it turns to look with its whole self and tips from side to side
                            out[5] = (float) (Math.sin(t * TAU / 83) * 0.07 * (1 - a));
                            out[4] = (float) lookYaw;
                            out[3] = v.lean * 0.8f + (float) lookPitch * 0.6f;
                        } else if ("flutter".equals(item.gait)) {
                            // a bat: thrown up a little by every beat of its wings
                            out[1] += (float) (-Math.sin(v.flap) * 0.022);
                            out[5] = (float) (Math.sin(t * TAU / 29) * 0.05);
                        }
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

    /** The stroke of a jellyfish's bell (0 … 1): quick together, slowly open again – faster when it follows its player (`amount`). */
    private static float bell(float ticks, float amount) {
        double turn = ticks / 40.0;
        double f = turn - Math.floor(turn);
        double s = f < 0.24 ? Math.sin(f / 0.24 * Math.PI / 2) : Math.cos((f - 0.24) / 0.76 * Math.PI / 2);
        return (float) (s * s * (0.75 + 0.25 * amount));
    }

    /**
     * The walkers that do not trot (an item's "gait"): a penguin waddles – rolling from foot to foot, its flippers out
     * for balance, and paddles with them in water; a slime hops – up with every step, squashed as it lands, wobbling
     * while it waits; a turtle crawls – slow legs under the shell, its head out to look around and drawn in when it
     * settles down.
     */
    private static void gait(Item item, Part p, Pets.View v, float[] out, double lookYaw, double lookPitch) {
        float t = v.ticks;
        float a = v.amount;
        float ground = 1 - v.air;
        boolean front = p.anim == Anim.LEG_FL || p.anim == Anim.LEG_FR;
        double off = p.anim == Anim.LEG_FL || p.anim == Anim.LEG_BR ? 0 : Math.PI;
        switch (item.gait) {
            case "waddle" -> {
                switch (p.anim) {
                    case BODY -> {
                        out[5] = (float) (Math.sin(v.phase) * 0.17 * a * ground * (1 - v.swim) + Math.sin(t * TAU / 90) * 0.02 * (1 - a));
                        out[1] = (float) (-Math.abs(Math.cos(v.phase)) * 0.012 * a * ground);
                        // on its belly in the water, leaning back a little while it waits
                        out[3] = v.lean + 1.1f * v.swim - 0.07f * v.sit;
                    }
                    case HEAD -> {
                        out[5] = (float) (-Math.sin(v.phase) * 0.1 * a * ground);
                        out[3] = (float) (lookPitch - 0.9 * v.swim + 0.07 * v.sit);
                        out[4] = (float) lookYaw;
                    }
                    case TAIL -> out[4] = (float) (Math.sin(t * TAU / (26 - 14 * a)) * 0.3);
                    case LEG_FL, LEG_FR, LEG_BL, LEG_BR -> out[3] = (float) (Math.sin(v.phase + off) * 0.6 * a * ground * (1 - v.swim) + (0.9 + Math.sin(t * 0.8 + off) * 0.4) * v.swim - 0.5 * v.air);
                    case BEAT_LEFT, BEAT_RIGHT -> {
                        float sign = p.anim == Anim.BEAT_LEFT ? 1 : -1;
                        // held out a little for balance, flapping now and then; long strokes in the water
                        double u = (t + (sign > 0 ? 0 : 7)) % 140;
                        double flap = u < 16 ? Math.abs(Math.sin(u / 16 * Math.PI * 3)) * (1 - u / 16) : 0;
                        double swim = (0.5 + 0.5 * Math.sin(t * 0.55)) * v.swim;
                        out[5] = (float) (-(0.1 + 0.34 * a * Math.abs(Math.sin(v.phase)) + 0.7 * flap * (1 - a) + 1.2 * swim + 0.8 * v.air) * sign);
                    }
                    default -> {
                    }
                }
            }
            case "hop" -> {
                switch (p.anim) {
                    case BODY -> {
                        double hop = Math.abs(Math.sin(v.phase * 0.5));
                        out[1] = (float) (-hop * 0.2 * a * ground * (1 - v.swim));
                        // squashed as it lands and takes off, a slow wobble while it waits
                        out[6] = (float) (1 + (0.1 * (hop - 0.55)) * a + Math.sin(t * TAU / 33) * 0.025 * (1 - a) - 0.05 * v.sit);
                        out[3] = v.lean * 0.6f;
                        out[4] = (float) (lookYaw * 0.6);
                    }
                    case HEAD -> {
                        // the core inside the jelly: it lags a little behind the hop
                        double hop = Math.abs(Math.sin(v.phase * 0.5 - 0.5));
                        out[1] = (float) (hop * 0.025 * a + Math.sin(t * TAU / 33 + 1) * 0.008);
                    }
                    default -> {
                    }
                }
            }
            default -> { // "crawl"
                switch (p.anim) {
                    case BODY -> {
                        out[5] = (float) (Math.sin(v.phase) * 0.05 * a * ground);
                        out[1] = (float) (0.035 * v.sit - Math.abs(Math.sin(v.phase)) * 0.006 * a);
                        out[3] = v.lean * 0.5f;
                    }
                    case HEAD -> {
                        // out and looking round; drawn back under the shell when it has settled down
                        out[2] = 0.085f * v.sit;
                        out[3] = (float) ((lookPitch - 0.18 * Math.sin(v.phase) * a) * (1 - v.sit) - 0.3 * v.swim);
                        out[4] = (float) (lookYaw * (1 - v.sit));
                    }
                    case TAIL -> out[4] = (float) (Math.sin(t * TAU / (30 - 12 * a)) * 0.35 * (1 - v.sit));
                    case LEG_FL, LEG_FR, LEG_BL, LEG_BR -> {
                        double step = Math.sin(v.phase + off) * 0.55 * a * ground;
                        double paddle = Math.sin(t * 0.5 + off) * 0.7;
                        out[3] = (float) (step * (1 - v.swim) + paddle * v.swim);
                        // the legs go out sideways a little with each step, and in under the shell while it rests
                        out[5] = (float) ((p.anim == Anim.LEG_FL || p.anim == Anim.LEG_BL ? -1 : 1) * (0.12 * Math.abs(step) + 0.5 * v.swim));
                        out[1] = -0.035f * v.sit;
                        out[6] = 1 - 0.35f * v.sit;
                        if (!front) out[2] = -0.02f * v.sit;
                    }
                    default -> {
                    }
                }
            }
        }
    }

    /**
     * The matrix (column after column, like JOML's) of part `index` of a pet in the pet's frame for this moment: its
     * joint and animation, on top of the parts it hangs on. scratch: {@link #MOVE} floats. False: the part is not
     * there at this moment (eyelids between two blinks).
     */
    public static boolean petMatrix(Item item, int index, Pets.View v, float[] out, float[] scratch) {
        Part p = item.parts.get(index);
        float px = p.px;
        float py = p.py;
        float pz = p.pz;
        if (p.parent >= 0 && p.parent < index) {
            int known = Joints.known(item, v, p.parent, out);
            if (known == Joints.GONE) return false;
            if (known == Joints.UNKNOWN && !Joints.keep(item, v, p.parent, petMatrix(item, p.parent, v, out, scratch), out)) return false;
            Part q = item.parts.get(p.parent);
            px -= q.px;
            py -= q.py;
            pz -= q.pz;
        } else {
            identity(out);
            if (v.acting) PetMoves.whole(v.build, v, out);
        }
        animatePet(item, p, v, scratch);
        // a trick, or dancing along with its player
        if (v.acting) PetMoves.part(item, p, v, scratch);
        if (scratch[7] <= 0.004f || scratch[6] <= 0.004f) return false;
        translate(out, px + scratch[0], py + scratch[1], pz + scratch[2]);
        rotate(out, scratch[3], scratch[4], scratch[5]);
        if (scratch[6] != 1) scale(out, scratch[6]);
        return true;
    }

    private static void identity(float[] m) {
        java.util.Arrays.fill(m, 0, 16, 0);
        m[0] = m[5] = m[10] = m[15] = 1;
    }

    /** m = m · translation. */
    static void translate(float[] m, float x, float y, float z) {
        for (int r = 0; r < 4; r++) m[12 + r] += m[r] * x + m[4 + r] * y + m[8 + r] * z;
    }

    /** m = m · Rz · Ry · Rx (the order of the game's model parts). Nothing is allocated: this runs for every part every frame. */
    static void rotate(float[] m, float rx, float ry, float rz) {
        if (rx == 0 && ry == 0 && rz == 0) return;
        float cx = (float) Math.cos(rx);
        float sx = (float) Math.sin(rx);
        float cy = (float) Math.cos(ry);
        float sy = (float) Math.sin(ry);
        float cz = (float) Math.cos(rz);
        float sz = (float) Math.sin(rz);
        float r00 = cz * cy;
        float r10 = sz * cy;
        float r20 = -sy;
        float r01 = cz * sy * sx - sz * cx;
        float r11 = sz * sy * sx + cz * cx;
        float r21 = cy * sx;
        float r02 = cz * sy * cx + sz * sx;
        float r12 = sz * sy * cx - cz * sx;
        float r22 = cy * cx;
        for (int r = 0; r < 4; r++) {
            float a = m[r];
            float b = m[4 + r];
            float c = m[8 + r];
            m[r] = a * r00 + b * r10 + c * r20;
            m[4 + r] = a * r01 + b * r11 + c * r21;
            m[8 + r] = a * r02 + b * r12 + c * r22;
        }
    }

    /** m = m · the same size change every way. */
    private static void scale(float[] m, float k) {
        for (int i = 0; i < 12; i++) m[i] *= k;
    }

    /** m = m · a size change of its own each way (squash and stretch). */
    static void scale(float[] m, float kx, float ky, float kz) {
        for (int r = 0; r < 4; r++) {
            m[r] *= kx;
            m[4 + r] *= ky;
            m[8 + r] *= kz;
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
        Map<String, Item> byId = new LinkedHashMap<>();
        for (JsonElement e : root.getAsJsonArray("items")) {
            JsonObject o = e.getAsJsonObject();
            JsonArray size = o.getAsJsonArray("texture");
            float tw = size.get(0).getAsFloat();
            float th = size.get(1).getAsFloat();
            float density = o.get("density").getAsFloat();
            boolean glow = o.has("glow") && o.get("glow").getAsBoolean();
            List<Part> parts = new ArrayList<>();
            JsonArray list = o.getAsJsonArray("parts");
            // where each part of the file ended up: parents are counted by place in the file
            int[] placed = new int[list.size()];
            int pieces = 0;
            Part before = null;
            for (int n = 0; n < list.size(); n++) {
                Part part = part(list.get(n).getAsJsonObject(), density, tw, th, glow, placed, n);
                // what never moves on its bone is one draw, however many joints it was built of – half of all parts are like that
                // (not a pet's: those move with what the pet does)
                boolean still = part.bone != Bone.PET && part.anim == Anim.NONE && (part.parent < 0 || parts.get(part.parent).still());
                if (before == null || !before.beside(part)) pieces++;
                before = part;
                if (still) part = at0(part);
                int same = parts.size() - 1;
                if (still) while (same >= 0 && !(parts.get(same).still() && parts.get(same).like(part) && parts.get(same).firm == part.firm)) same--;
                Part last = same < 0 ? null : parts.get(same);
                // parts that hang at the same place and move together become one (the halo's ring is one draw, not
                // twelve) – not a pet's, and not one that hangs on another part
                if (last != null && last.beside(part) && last.firm == part.firm) {
                    float[] both = java.util.Arrays.copyOf(last.all, last.all.length + part.all.length);
                    System.arraycopy(part.all, 0, both, last.all.length, part.all.length);
                    int face = 4 * STRIDE;
                    byte[] traits = last.traits == null && part.traits == null ? null : new byte[both.length / face];
                    if (last.traits != null) System.arraycopy(last.traits, 0, traits, 0, last.traits.length);
                    if (part.traits != null) System.arraycopy(part.traits, 0, traits, last.all.length / face, part.traits.length);
                    parts.set(same, new Part(part.bone, part.px, part.py, part.pz, part.anim, -1, both, traits, last.firm && part.firm, part.phase, part.rate, part.glow, part.clear, part.arms, part.hide));
                } else {
                    parts.add(part);
                    same = parts.size() - 1;
                }
                placed[n] = same;
            }
            String id = o.get("id").getAsString();
            boolean walks = "walk".equals(text(o, "move"));
            float hover = o.has("hover") ? o.get("hover").getAsFloat() : 1.5f;
            String file = text(o, "file");
            Item item = new Item(id, o.get("slot").getAsString(), glow, Collections.unmodifiableList(parts), walks, hover, wingStyle(o.get("wing")), text(o, "gait"),
                    file == null ? id : file, (int) number(o, "season", 0), Math.max(1, Math.min(32, (int) number(o, "frames", 1))), Math.max(1, Math.min(30, (int) number(o, "fps", 8))), number(o, "low", 0) / 16);
            item.pieces = pieces;
            items.put(item.slot + '/' + id, item);
            byId.putIfAbsent(id, item);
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
                trails.put(id, new Trail(id, List.copyOf(particles), (int) number(o, "season", 0)));
            }
        }
        return new Catalog(Collections.unmodifiableMap(items), Collections.unmodifiableMap(byId), Collections.unmodifiableMap(capes), Collections.unmodifiableMap(trails));
    }

    /** A part that never moves, its corners counted from the thing's middle instead of its own joint. */
    private static Part at0(Part p) {
        float[] q = p.all.clone();
        for (int i = 0; i < q.length; i += STRIDE) {
            q[i] += p.px;
            q[i + 1] += p.py;
            q[i + 2] += p.pz;
        }
        return new Part(p.bone, 0, 0, 0, p.anim, -1, q, p.traits, p.firm, 0, 1, p.glow, p.clear, p.arms, p.hide);
    }

    private static WingStyle wingStyle(JsonElement e) {
        if (!(e instanceof JsonObject o)) return WingStyle.PLAIN;
        WingStyle d = WingStyle.PLAIN;
        return new WingStyle(number(o, "rest", d.rest), number(o, "spread", d.spread), number(o, "idle", d.idle), number(o, "beat", d.beat),
                Math.max(0.2f, Math.min(4, number(o, "tempo", d.tempo))), number(o, "lag", d.lag), number(o, "curl", d.curl), number(o, "lift", d.lift),
                (int) number(o, "shape", d.shape), number(o, "shiver", d.shiver), number(o, "tuck", d.tuck));
    }

    private static float number(JsonObject o, String key, float otherwise) {
        return o.get(key) instanceof JsonPrimitive v ? v.getAsFloat() : otherwise;
    }

    private static Part part(JsonObject o, float density, float tw, float th, boolean itemGlow, int[] placed, int place) {
        float[] pivot = floats(o.getAsJsonArray("pivot"));
        float[] rot = o.has("rot") ? floats(o.getAsJsonArray("rot")) : new float[3];
        float scale = o.has("scale") ? o.get("scale").getAsFloat() : 1f;
        Anim anim = switch (o.has("anim") ? o.get("anim").getAsString() : "") {
            case "flapL" -> Anim.FLAP_LEFT;
            case "flapR" -> Anim.FLAP_RIGHT;
            case "foldL" -> Anim.FOLD_LEFT;
            case "foldR" -> Anim.FOLD_RIGHT;
            case "bob" -> Anim.BOB;
            case "glow" -> Anim.GLOW;
            case "orbit" -> Anim.ORBIT;
            case "flicker" -> Anim.FLICKER;
            case "dangle" -> Anim.DANGLE;
            case "glint" -> Anim.GLINT;
            case "twitch" -> Anim.TWITCH;
            case "pulse" -> Anim.PULSE;
            case "blink" -> Anim.BLINK;
            case "ear" -> Anim.EAR;
            case "wisp" -> Anim.WISP;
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
            case "spin" -> Anim.SPIN;
            case "float" -> Anim.FLOAT;
            case "shimmer" -> Anim.SHIMMER;
            case "rotor" -> Anim.ROTOR;
            case "turn" -> Anim.TURN;
            case "roll" -> Anim.ROLL;
            case "sway" -> Anim.SWAY;
            default -> Anim.NONE;
        };
        List<float[]> quads = new ArrayList<>();
        // what is known of the sides of each box (tools/faces.py)
        JsonArray known = o.get("faces") instanceof JsonArray f && f.size() == o.getAsJsonArray("boxes").size() ? f : null;
        List<Byte> traits = new ArrayList<>();
        boolean firm = known != null;
        int nth = 0;
        for (JsonElement be : o.getAsJsonArray("boxes")) {
            JsonObject b = be.getAsJsonObject();
            int first = quads.size();
            float[] size = floats(b.getAsJsonArray("size"));
            box(quads, floats(b.getAsJsonArray("origin")), size, floats(b.getAsJsonArray("uv")), b.has("inflate") ? b.get("inflate").getAsFloat() : 0f,
                    b.has("mirror") && b.get("mirror").getAsBoolean(), density, tw, th);
            if (known == null) continue;
            int sides = known.get(nth++).getAsInt();
            firm &= (sides & 128) != 0;
            boolean flat = size[0] * size[2] > 0, side = size[2] * size[1] > 0, face = size[0] * size[1] > 0;
            boolean[] there = {flat, flat, side, face, side, face};
            for (int i = 0, at = first; i < 6; i++) {
                if (!there[i]) continue;
                if ((sides >> i & 1) == 0) {
                    quads.remove(at); // (nothing is painted on it)
                    continue;
                }
                traits.add((byte) ((sides & 64) != 0 ? (sides >> 8 + i & 1) != 0 ? SHUT | PRESSED : SHUT : (sides >> 8 + i & 1) != 0 ? PRESSED : 0));
                at++;
            }
        }
        byte[] what = known == null ? null : new byte[traits.size()];
        if (what != null) for (int i = 0; i < what.length; i++) what[i] = traits.get(i);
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
            case "rightLeg" -> Bone.RIGHT_LEG;
            case "leftLeg" -> Bone.LEFT_LEG;
            case "root" -> Bone.ROOT;
            default -> Bone.BODY;
        };
        int parent = o.has("parent") ? o.get("parent").getAsInt() : -1;
        parent = parent >= 0 && parent < place ? placed[parent] : -1;
        boolean glow = o.has("glow") ? o.get("glow").getAsBoolean() : itemGlow;
        boolean clear = o.has("clear") && o.get("clear").getAsBoolean();
        String armsFor = text(o, "arms");
        int arms = "wide".equals(armsFor) ? ARMS_WIDE : "slim".equals(armsFor) ? ARMS_SLIM : ARMS_ANY;
        String under = text(o, "hide");
        int hide = "head".equals(under) ? HIDE_HEAD : "chest".equals(under) ? HIDE_CHEST : "legs".equals(under) ? HIDE_LEGS : "feet".equals(under) ? HIDE_FEET : "eyes".equals(under) ? HIDE_EYES : 0;
        return new Part(bone, pivot[0] / 16f, pivot[1] / 16f, pivot[2] / 16f, anim, parent, data, what, firm, number(o, "phase", 0), number(o, "rate", 1), glow, clear, arms, hide);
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
