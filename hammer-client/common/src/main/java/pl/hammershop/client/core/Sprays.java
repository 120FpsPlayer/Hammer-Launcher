package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.feature.GraffitiModule;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.IntPredicate;

/**
 * Graffiti: the player sprays one of our own pictures (ids and order: {@link Styles#SPRAYS}, art: tools/gen_sprays.py) on
 * the block face they look at. Only a picture on the screens of the players with Hammer Client – the block never
 * changes and nothing goes to the game's server. Hammer's website keeps it for {@link #LIFE_MS} and hands it to the
 * players near that place (POST spray, GET sprays); in a world of one's own, or without the website, it is drawn here
 * all the same.
 *
 * <p><b>Why a place is a hash.</b> The website has to know which graffiti belong together, but it has no business
 * knowing where anybody plays. So a place is a <em>cell</em>: the first 16 bytes of SHA-256 over what the players of
 * one world all know – the server's name (or, where a name says nothing, the spot the compass points to: {@link #place}),
 * the dimension and a 64 × 64 square of it. Two players at the same wall make the same cell; the website only sees 32
 * hex digits, and x and z inside that square. It is never told the server, the world or the coordinates ({@link #cell}).
 *
 * <p>The hashed world seed would be the obvious thing to use, but the game stopped handing it to the players in 26.4:
 * somebody on 26.4 and somebody on 1.21 at one wall would then never see each other's graffiti.
 *
 * <p>A picture is {@link #SIZE} blocks wide and lies flat on the face. It is cut along the blocks: a part whose block
 * behind is gone, has no full face there or is covered by a block in front is not drawn ({@link #pieces}).
 */
public final class Sprays {
    /** Width and height of a picture (blocks). */
    public static final float SIZE = 1.75f;
    static final float HALF = SIZE / 2;
    /** How long graffiti stays, and how long before the end it starts to fade (ms) – the website says the same. */
    public static final long LIFE_MS = 10 * 60_000L;
    static final long FADE_MS = 20_000L;
    /** One graffiti this often; a player has at most this many at a time, the oldest goes (the website says the same). */
    public static final long GAP_MS = 2500L;
    public static final int MAX_OWN = 3;
    /** The picture sprays in over this time, and washes off over this. */
    public static final long SPRAY_MS = 620L;
    static final long WASH_MS = 700L;
    /** Side of a cell's square (blocks), how many cells one question may name and how far from the camera graffiti is drawn. */
    static final int SQUARE = 64;
    static final int MAX_CELLS = 16;
    public static final double RANGE = 48;
    /** At most this many are drawn (the nearest) and kept. */
    public static final int MAX_DRAWN = 64;
    static final int MAX_KEPT = 512;
    /** How far a wall may be (blocks): as far as the hand reaches – the game's own crosshair says what is there. */
    public static final double REACH = 5;
    /** Holding the key this long opens the picker instead of spraying. */
    public static final long HOLD_MS = 300L;

    /** The faces of a block in the game's own order; the website knows them by these names. */
    static final List<String> FACES = List.of("down", "up", "north", "south", "west", "east");
    static final int DOWN = 0, UP = 1, NORTH = 2, SOUTH = 3, WEST = 4, EAST = 5;
    /** Per face: the normal and the picture's right and up as {x, y, z} (on the floor and the ceiling at turn 0 – facing south). */
    private static final int[][] NORMAL = {{0, -1, 0}, {0, 1, 0}, {0, 0, -1}, {0, 0, 1}, {-1, 0, 0}, {1, 0, 0}};
    /** Where a player looks at turn 0 … 3 (south, west, north, east) and what is to the right of it. */
    private static final int[][] AHEAD = {{0, 0, 1}, {-1, 0, 0}, {0, 0, -1}, {1, 0, 0}};
    private static final int[][] ASIDE = {{-1, 0, 0}, {0, 0, -1}, {1, 0, 0}, {0, 0, 1}};
    private static final int[] YAXIS = {0, 1, 0};
    /** Ends of addresses that say nothing: names of a home network, tunnels, servers made in the launcher and home-made names (the owner has no address, or localhost). */
    private static final String[] NO_NAME = {".local", ".lan", ".home", ".internal", ".localdomain", ".e4mc.link", ".playit.gg", ".ply.gg", ".joinmc.link",
            ".hammerclient.com", ".ngrok.io", ".essential.gg", ".ddns.net", ".duckdns.org", ".hopto.org", ".zapto.org", ".no-ip.org", ".no-ip.biz", ".sytes.net"};
    private static final String[] FIRST_WORDS = {"play.", "mc.", "www.", "join.", "gra."};
    /** The light on a face, a little softer than the game's own shading of blocks. */
    private static final float[] SHADE = {0.74f, 1f, 0.92f, 0.92f, 0.85f, 0.85f};

    /** What graffiti needs from the game; the version layer sets it. Null: this game version has none. */
    public interface World {
        /** The spot the crosshair touches on a block within reach: {x, y, z, face} into `out`; false when it touches none. */
        boolean look(double[] out);

        /** The block at (x, y, z) has a full face on this side and nothing solid lies on it. */
        boolean wall(int x, int y, int z, int face);

        /** The world is there (loaded) at this column. */
        boolean loaded(int x, int z);

        /** Block and sky light of the block at (x, y, z), packed the way the game's shaders read it. */
        int light(int x, int y, int z);

        /** Where the compass points – the world's spawn, packed into one number; the game tells it to every player. */
        long home();

        /** The world and the connection as the game holds them: other ones after joining another server ({@link Entrances}). */
        Object level();

        Object connection();

        /** The player only watches (the others do not see them). */
        boolean spectator();

        /** The can's hiss at that place (our own sound). */
        void hiss(double x, double y, double z, float volume, float pitch);
    }

    public static volatile World world;

    /** Where a picture's corner goes: a place relative to the picture's middle, texture coordinates, colour and light. */
    public interface Sink {
        void vertex(float x, float y, float z, float u, float v, int argb, int light);
    }

    /** One graffiti on a wall. */
    public static final class Mark {
        public final String spray;
        final String by;
        public final boolean own;
        public final int face;
        final int turn;
        public final double x, y, z;
        /** The world and dimension it is in ({@link #place}). */
        final String where;
        final String cell;
        volatile String id;
        /** When it was sprayed, when its spraying started on this screen, when it was washed off (0 = not). */
        volatile long at;
        final long shownAt;
        final boolean fresh;
        volatile long washedAt;
        /** Its parts, one per block: {p0, q0, p1, q1} from the middle along the plane's two axes; the light in their corners. */
        final float[] part = new float[9 * 4];
        final int[] light = new int[9 * 4];
        int parts;
        /** Blocks behind it that were seen broken: that part stays gone. */
        private int broken;
        private int seen;
        private long looked;
        /** How many older ones lie under it – it is drawn a hair further out. */
        public int over;
        /** How far from the camera it was when the list was made (squared). */
        double far;
        /** The version layer's drawing of it, kept so nothing is made anew every frame. */
        public Object painter;

        Mark(String spray, String by, boolean own, int face, int turn, double x, double y, double z, String where, String cell, String id, long at, long shownAt, boolean fresh) {
            this.spray = spray;
            this.by = by;
            this.own = own;
            this.face = face;
            this.turn = turn;
            this.x = x;
            this.y = y;
            this.z = z;
            this.where = where;
            this.cell = cell;
            this.id = id;
            this.at = at;
            this.shownAt = shownAt;
            this.fresh = fresh;
        }

        boolean over(long now) {
            return now - at >= LIFE_MS || washedAt != 0 && now - washedAt >= WASH_MS;
        }

        public int parts() {
            return parts;
        }
    }

    private static final List<Mark> MARKS = new ArrayList<>();
    /** The ones drawn now, the nearest first, at most {@link #MAX_DRAWN}. */
    private static Mark[] drawn = new Mark[0];
    private static final double[] SPOT = new double[4];
    private static final Map<Long, String> CELLS = new HashMap<>();
    private static String where = "";
    private static long home;
    /** The world and the connection last seen, to notice another server behind the same address. */
    private static java.lang.ref.WeakReference<Object> level = new java.lang.ref.WeakReference<>(null);
    private static java.lang.ref.WeakReference<Object> connection = new java.lang.ref.WeakReference<>(null);
    private static String dimension = "";
    private static long lastOwn;
    private static long keyDown;
    /** When a picture was picked on the emote wheel, 0 = none waits. */
    private static long wantedAt;
    private static boolean keyChecked;
    private static int ticks;

    private static volatile boolean busyPoll;
    private static volatile boolean busySend;
    private static volatile long nextPoll;
    private static volatile long quietUntil;
    private static String asked = "";
    private static long askedAt;
    /** Answers of the website wait here for the game's own thread. */
    private static final ConcurrentLinkedQueue<Runnable> LATER = new ConcurrentLinkedQueue<>();
    private static HttpClient http;

    private Sprays() {
    }

    /** The module is on (the key does something and graffiti is drawn). */
    public static boolean on() {
        return Modules.graffiti != null && Modules.graffiti.enabled();
    }

    // ───────────── places (pure) ─────────────

    /** The cell of a square of a world – 32 hex digits – or null when nothing tells this world from another. */
    static String cell(long home, String address, String dimension, int squareX, int squareZ) {
        String place = place(home, address, dimension);
        if (place == null) return null;
        try {
            byte[] sum = MessageDigest.getInstance("SHA-256").digest(("hammer-graffiti/1|" + place + "|" + squareX + "|" + squareZ).getBytes(StandardCharsets.UTF_8));
            StringBuilder s = new StringBuilder(32);
            for (int i = 0; i < 16; i++) s.append(Character.forDigit(sum[i] >> 4 & 15, 16)).append(Character.forDigit(sum[i] & 15, 16));
            return s.toString();
        } catch (NoSuchAlgorithmException e) {
            return null; // every Java has it
        }
    }

    /**
     * The world and the dimension in words – stays on this computer, only its hash is ever sent. A server with a name of
     * its own is that name. A number, „localhost”, a home network or a tunnel says nothing: the owner of such a world has
     * another address (or none) than the friends who joined it, so there the world's spawn stands for it.
     */
    static String place(long home, String address, String dimension) {
        if (dimension == null || dimension.isEmpty()) return null;
        String name = name(address);
        return (name.isEmpty() ? "h" + Long.toHexString(home) : "a" + name) + "|" + dimension;
    }

    /**
     * The server's name out of what somebody typed: „Play.Example.com.:25565”, „mc.example.com” and „example.com” are one
     * server – lower case, no dot at the end, no usual port, no usual first word. Another port stays: many small servers
     * share one name and differ by it. „” for an address that is no name ({@link #place}).
     */
    static String name(String typed) {
        String a = typed == null ? "" : typed.trim().toLowerCase(Locale.ROOT);
        if (a.startsWith("[") || a.indexOf(':') != a.lastIndexOf(':')) return ""; // IPv6
        int colon = a.indexOf(':');
        String port = colon < 0 ? "" : a.substring(colon + 1);
        if (colon >= 0) a = a.substring(0, colon);
        while (a.endsWith(".")) a = a.substring(0, a.length() - 1);
        if (a.indexOf('.') < 0 || a.matches("[0-9.]+")) return "";
        for (String end : NO_NAME) if (a.endsWith(end)) return "";
        for (String word : FIRST_WORDS) {
            if (a.startsWith(word) && a.indexOf('.', word.length()) > 0) {
                a = a.substring(word.length());
                break;
            }
        }
        return port.isEmpty() || port.equals("25565") ? a : a + ":" + port;
    }

    static int square(double v) {
        return (int) Math.floor(v / SQUARE);
    }

    /** The turn on the floor or the ceiling for somebody who looks this way (yaw in degrees, 0 = south). */
    static int turn(int face, float yaw) {
        return face > UP ? 0 : Math.floorMod((int) Math.floor((yaw + 45f) / 90f), 4);
    }

    /** The picture's right on this face at this turn. */
    private static int[] right(int face, int turn) {
        return switch (face) {
            case NORTH -> ASIDE[0];
            case SOUTH -> ASIDE[2];
            case WEST -> ASIDE[3];
            case EAST -> ASIDE[1];
            default -> ASIDE[turn];
        };
    }

    /** The picture's up: on a wall the sky, on the floor away from the one who sprayed it, on the ceiling towards them. */
    private static int[] up(int face, int turn) {
        return face > UP ? YAXIS : face == UP ? AHEAD[turn] : AHEAD[turn + 2 & 3];
    }

    // The plane of a face has two axes, p and q: a wall that looks north or south x and y, one that looks west or east
    // z and y, the floor and the ceiling x and z. The third is its depth.
    static double p(int face, double x, double y, double z) {
        return face >= WEST ? z : x;
    }

    static double q(int face, double x, double y, double z) {
        return face <= UP ? z : y;
    }

    static double depth(int face, double x, double y, double z) {
        return face <= UP ? y : face <= SOUTH ? z : x;
    }

    /** Whether the block behind the plane at (p, q) carries paint there. `depth`: the plane's own coordinate. */
    static boolean holds(World w, int face, int p, int q, double depth) {
        int d = (int) Math.round(depth) - ((face & 1) == 1 ? 1 : 0);
        return face <= UP ? w.wall(p, d, q, face) : face <= SOUTH ? w.wall(p, q, d, face) : w.wall(d, q, p, face);
    }

    private static int lightAt(World w, int face, int p, int q, double depth) {
        int d = (int) Math.round(depth) - ((face & 1) == 1 ? 0 : 1);
        return face <= UP ? w.light(p, d, q) : face <= SOUTH ? w.light(p, q, d) : w.light(d, q, p);
    }

    /**
     * Where the middle goes along one axis: where the player pointed, moved just enough that the picture stays on the
     * wall when the wall is long enough for it, and in the middle of one that is not.
     */
    static double fit(double at, IntPredicate wall) {
        int cell = (int) Math.floor(at);
        int a = cell, b = cell + 1;
        while (a > cell - 2 && wall.test(a - 1)) a--;
        while (b < cell + 3 && wall.test(b)) b++;
        if (b - a < SIZE) return (a + b) / 2.0;
        return Math.max(a + HALF, Math.min(b - HALF, at));
    }

    /** Cuts a picture along the blocks behind it: only parts on a full, uncovered face stay. */
    static void pieces(Mark m, World w) {
        double cp = p(m.face, m.x, m.y, m.z), cq = q(m.face, m.x, m.y, m.z), depth = depth(m.face, m.x, m.y, m.z);
        int p0 = (int) Math.floor(cp - HALF + 1e-4), p1 = (int) Math.floor(cp + HALF - 1e-4);
        int q0 = (int) Math.floor(cq - HALF + 1e-4), q1 = (int) Math.floor(cq + HALF - 1e-4);
        int n = 0;
        for (int q = q0; q <= q1; q++) {
            for (int p = p0; p <= p1; p++) {
                int bit = 1 << (q - q0) * 3 + (p - p0);
                boolean there = holds(w, m.face, p, q, depth);
                if (there) m.seen |= bit;
                else if ((m.seen & bit) != 0) m.broken |= bit;
                if (!there || (m.broken & bit) != 0 || n >= 9) continue;
                m.part[n * 4] = (float) (Math.max(p, cp - HALF) - cp);
                m.part[n * 4 + 1] = (float) (Math.max(q, cq - HALF) - cq);
                m.part[n * 4 + 2] = (float) (Math.min(p + 1, cp + HALF) - cp);
                m.part[n * 4 + 3] = (float) (Math.min(q + 1, cq + HALF) - cq);
                int here = lightAt(w, m.face, p, q, depth);
                for (int k = 0; k < 4; k++) m.light[n * 4 + k] = corner(w, m.face, p, q, depth, (k & 1) == 0 ? -1 : 1, (k & 2) == 0 ? -1 : 1, here);
                n++;
            }
        }
        m.parts = n;
    }

    /** The light in a block's corner, mixed with the three blocks that meet there (like the game's smooth lighting). */
    private static int corner(World w, int face, int p, int q, double depth, int dp, int dq, int here) {
        int block = here & 0xFFFF, sky = here >>> 16 & 0xFFFF, n = 1;
        for (int k = 0; k < 3; k++) {
            int l = lightAt(w, face, p + (k == 1 ? 0 : dp), q + (k == 0 ? 0 : dq), depth);
            if (l == 0) continue; // inside a block, or as dark as one
            block += l & 0xFFFF;
            sky += l >>> 16 & 0xFFFF;
            n++;
        }
        return block / n | sky / n << 16;
    }

    // ───────────── how it looks at a moment (pure) ─────────────

    /** How strong the whole picture is: it fades over its last {@link #FADE_MS}, and quickly when it is washed off. */
    static float strength(Mark m, long now) {
        float a = Math.max(0f, Math.min(1f, (m.at + LIFE_MS - now) / (float) FADE_MS));
        if (m.washedAt != 0) a *= Math.max(0f, 1 - (now - m.washedAt) / (float) WASH_MS);
        if (!m.fresh) a *= Math.min(1f, Math.max(0f, (now - m.shownAt) / 400f));
        return a;
    }

    /** How much of the paint is on the wall at (u, v) of the picture, `s` (0 … 1) of the way through the spraying: the can sweeps from the top in rows. */
    static float covered(float u, float v, float s) {
        if (s >= 1) return 1;
        float row = Math.min(3, (int) (v * 4));
        float along = ((int) row & 1) == 0 ? u : 1 - u;
        float order = (row + along) / 4f * 0.55f + v * 0.45f;
        return Math.max(0f, Math.min(1f, (s * 1.22f - order) / 0.22f));
    }

    /** Where the can points `s` of the way through the spraying: {u, v} of the picture. */
    static void aim(float s, float[] uv) {
        float r = Math.max(0f, Math.min(0.999f, s)) * 4;
        int row = (int) r;
        float along = r - row;
        uv[0] = 0.12f + 0.76f * ((row & 1) == 0 ? along : 1 - along);
        uv[1] = 0.14f + 0.72f * Math.min(1f, r / 4f);
    }

    /** The spraying's part done (0 … 1); 1 for one that was there before. */
    static float done(Mark m, long now) {
        return m.fresh ? Math.max(0f, Math.min(1f, (now - m.shownAt) / (float) SPRAY_MS)) : 1f;
    }

    /** Which of the texture's three sizes to use at this distance (0 = 256 px, 1 = 128, 2 = 64): about one per screen pixel. */
    static int level(double distance) {
        return distance < 9 ? 0 : distance < 18 ? 1 : 2;
    }

    /**
     * Writes a picture's quads into `out`, relative to its middle: its parts (cut finer while it is being sprayed), a
     * hair off the wall – further out the further away the camera is, so the depth buffer always tells them apart.
     */
    public static void paint(Mark m, double distance, long now, Sink out) {
        float whole = strength(m, now) * (float) Math.max(0, Math.min(1, (RANGE - distance) / 6));
        if (whole <= 0.004f) return;
        float s = done(m, now);
        int[] nn = NORMAL[m.face], r = right(m.face, m.turn), up = up(m.face, m.turn);
        float lift = 0.0025f + 0.0007f * (float) distance + 0.0012f * Math.min(12, m.over);
        // the texture is 256 × 384: the picture at 256 px, under it at 128 and (to its right) 64
        int level = level(distance);
        float tw = level == 0 ? 1f : level == 1 ? 0.5f : 0.25f, th = tw * 2 / 3, tu = level == 2 ? 0.5f : 0f, tv = level == 0 ? 0f : 2 / 3f;
        int shade = Math.round(255 * SHADE[m.face]);
        int rgb = shade << 16 | shade << 8 | shade;
        int cut = s < 1 ? 4 : 1;
        for (int i = 0; i < m.parts; i++) {
            float p0 = m.part[i * 4], q0 = m.part[i * 4 + 1], p1 = m.part[i * 4 + 2], q1 = m.part[i * 4 + 3];
            for (int b = 0; b < cut; b++) {
                for (int a = 0; a < cut; a++) {
                    for (int k = 0; k < 4; k++) {
                        // seen from the front: right-handed round the normal on every face
                        int c = k == 0 ? 0 : k == 1 ? 1 : k == 2 ? 3 : 2;
                        if (flipped(m.face)) c = k == 0 ? 0 : k == 1 ? 2 : k == 2 ? 3 : 1;
                        float fa = (a + (c & 1)) / (float) cut, fb = (b + (c >> 1)) / (float) cut;
                        float p = p0 + (p1 - p0) * fa, q = q0 + (q1 - q0) * fb;
                        float x = m.face >= WEST ? 0 : p, y = m.face <= UP ? 0 : q, z = m.face >= WEST ? p : m.face <= UP ? q : 0;
                        float u = 0.5f + (x * r[0] + z * r[2]) / SIZE, v = 0.5f - (x * up[0] + y * up[1] + z * up[2]) / SIZE;
                        float alpha = whole * covered(u, v, s);
                        int l = i * 4;
                        int light = mix(m.light[l], m.light[l + 1], m.light[l + 2], m.light[l + 3], fa, fb);
                        out.vertex(x + nn[0] * lift, y + nn[1] * lift, z + nn[2] * lift, tu + u * tw, tv + v * th, Math.round(alpha * 255) << 24 | rgb, light);
                    }
                }
            }
        }
    }

    /** On these faces p, q and the normal are left-handed, so the corners go the other way round. */
    private static boolean flipped(int face) {
        return face == UP || face == NORTH || face == EAST;
    }

    private static int mix(int a, int b, int c, int d, float fa, float fb) {
        float bl = lerp(lerp(a & 0xFFFF, b & 0xFFFF, fa), lerp(c & 0xFFFF, d & 0xFFFF, fa), fb);
        float sk = lerp(lerp(a >>> 16, b >>> 16, fa), lerp(c >>> 16, d >>> 16, fa), fb);
        return Math.round(bl) | Math.round(sk) << 16;
    }

    private static float lerp(float a, float b, float t) {
        return a + (b - a) * t;
    }

    /** The camera (relative to the picture's middle) sees its front. */
    public static boolean faces(Mark m, double cx, double cy, double cz) {
        int[] n = NORMAL[m.face];
        return n[0] * cx + n[1] * cy + n[2] * cz > 0;
    }

    /** The place of a picture's (u, v), world coordinates into `out`. */
    static void spot(Mark m, float u, float v, double[] out) {
        int[] r = right(m.face, m.turn), up = up(m.face, m.turn), n = NORMAL[m.face];
        double a = (u - 0.5) * SIZE, b = (0.5 - v) * SIZE;
        out[0] = m.x + r[0] * a + up[0] * b + n[0] * 0.02;
        out[1] = m.y + up[1] * b + n[1] * 0.02;
        out[2] = m.z + r[2] * a + up[2] * b + n[2] * 0.02;
    }

    // ───────────── the picture picked ─────────────

    /** The picked picture, if the player may still use it, else the first free one. */
    public static String chosen() {
        Config c = Hammer.config();
        String id = Modules.graffiti == null ? null : Modules.graffiti.picked();
        return c != null && Styles.maySpray(c, id, Hammer.plus()) ? id : Styles.SPRAYS.isEmpty() ? null : Styles.SPRAYS.get(0);
    }

    /** Hammer+ gives this picture (else it is bought in the launcher's shop). */
    public static boolean inPlus(String id) {
        Config c = Hammer.config();
        return c == null || c.plusCovers(Styles.SPRAY, id);
    }

    /** The slice of the emote wheel's page „Graffiti” that opens the whole wall ({@link pl.hammershop.client.screens.SpraysScreen}). */
    public static final String ALL = "all";

    /**
     * The emote wheel's page „Graffiti”: what the player may spray, in the order of the wall, then what Hammer+ or the shop
     * would add – seven pictures, the picked one always among them – and {@link #ALL}.
     */
    public static List<String> wheel() {
        Config c = Hammer.config();
        boolean plus = Hammer.plus();
        List<String> out = new ArrayList<>(8);
        for (int pass = 0; pass < 2; pass++) {
            for (String id : Styles.SPRAYS) if (out.size() < 7 && Styles.maySpray(c, id, plus) == (pass == 0)) out.add(id);
        }
        String chosen = chosen();
        if (chosen != null && !out.contains(chosen) && !out.isEmpty()) out.set(out.size() - 1, chosen);
        out.add(ALL);
        return out;
    }

    /** Picked on the wheel: this one is sprayed as soon as the wheel is gone. */
    public static void fromWheel(String id) {
        if (Modules.graffiti == null || !Styles.maySpray(Hammer.config(), id, Hammer.plus())) return;
        Modules.graffiti.pick(id);
        wantedAt = System.currentTimeMillis();
    }

    /** The picture's main colours (the mist of the can, the glow in the picker). */
    public static int[] colors(String id) {
        return COLORS.getOrDefault(id, COLORS.get("spray_hammer"));
    }

    private static final Map<String, int[]> COLORS = Map.ofEntries(
            Map.entry("spray_hammer", new int[] {0xFFA028, 0xFFE27A, 0xF05A14}), Map.entry("spray_gg", new int[] {0x5CE63C, 0xFF6AC8, 0xF6F25A}),
            Map.entry("spray_smile", new int[] {0xFFDC28, 0x2AD6FF, 0xFF9A1A}), Map.entry("spray_arrow", new int[] {0x2ACBF5, 0xFF4FB0, 0xFFE23A}),
            Map.entry("spray_crown", new int[] {0xFFC82A, 0xB45AFF, 0xFF6AA0}), Map.entry("spray_flame", new int[] {0xFF4A1E, 0xFFB41E, 0xFFF08A}),
            Map.entry("spray_skull", new int[] {0xF2F4FF, 0xFF3FB0, 0x9AA8E0}), Map.entry("spray_dragon", new int[] {0x2FBF4A, 0x8A4AFF, 0xFF8A1E}),
            Map.entry("spray_heart", new int[] {0xFF3F6A, 0x2AE0F0, 0xFF9AB4}), Map.entry("spray_bolt", new int[] {0xFFD42A, 0x3A6AFF, 0xFF5AE0}),
            Map.entry("spray_swords", new int[] {0x6AC8FF, 0xE84A4A, 0xFFD24A}), Map.entry("spray_ghost", new int[] {0xE8F0FF, 0x8A5AFF, 0x6AE8FF}),
            Map.entry("spray_alien", new int[] {0x6AE03C, 0x9A4AFF, 0xFF8AD8}), Map.entry("spray_rocket", new int[] {0x2AC8FF, 0xF0204A, 0xFFB01E}),
            Map.entry("spray_pizza", new int[] {0xFFC21A, 0xFF3F6A, 0xD8743A}), Map.entry("spray_rose", new int[] {0xF0184A, 0x2FC84A, 0xFFC21A}),
            Map.entry("spray_eye", new int[] {0xA02FF0, 0x1EF0C8, 0xFFFFFF}), Map.entry("spray_bigwave", new int[] {0x1AA8F8, 0xFFFFFF, 0xFF8A2A}),
            Map.entry("spray_wolf", new int[] {0x8A9ED0, 0x3A6AFF, 0xFFC21A}), Map.entry("spray_kitty", new int[] {0xFF8AC8, 0x1AB0F5, 0xFFF04A}),
            Map.entry("spray_duck", new int[] {0xFFD81E, 0x2AB8FF, 0xFF3F9A}), Map.entry("spray_lol", new int[] {0xFF7A3A, 0x1AC8FF, 0xFFE23A}),
            Map.entry("spray_rip", new int[] {0xA6B0DC, 0x8A4AFF, 0x4AD84A}), Map.entry("spray_boom", new int[] {0xFFC21A, 0xF0301C, 0x3AC8FF}),
            Map.entry("spray_samurai", new int[] {0xFF4A3A, 0xFFC21A, 0x5A3AC8}), Map.entry("spray_dragonring", new int[] {0xD8203A, 0xFFC21A, 0x7A3AF0}),
            Map.entry("spray_shark", new int[] {0x2A8AE8, 0xFF7A2A, 0xBFE8FF}), Map.entry("spray_fireskull", new int[] {0x2AA8FF, 0x7A4AFF, 0xFFC21A}),
            Map.entry("spray_astronaut", new int[] {0x8A4AFF, 0xFF6AC8, 0xFF8A2A}), Map.entry("spray_robot", new int[] {0xFF9A2A, 0x1AE8D8, 0xF0301C}),
            Map.entry("spray_stormwolf", new int[] {0x3A6AFF, 0xA86AFF, 0xFFE23A}), Map.entry("spray_can", new int[] {0x1AE8A0, 0xFF8A2A, 0xA84AFF}),
            Map.entry("spray_dagger", new int[] {0xF0305A, 0x1AE8C8, 0xFFC21A}), Map.entry("spray_tntcube", new int[] {0xFF5A1A, 0xFFC21A, 0x2AC8FF}),
            Map.entry("spray_mushking", new int[] {0xE8283A, 0x4AE05A, 0xFFD23A}), Map.entry("spray_catmask", new int[] {0xFF3F9A, 0x8AF03A, 0x6A4AE8}),
            Map.entry("spray_diamondhand", new int[] {0x5AC8FF, 0xFF5AB0, 0xFFC21A}), Map.entry("spray_wow", new int[] {0xFF5A2A, 0x1AC8FF, 0x4AE05A}),
            Map.entry("spray_koi", new int[] {0xFF7A2A, 0x2AA8FF, 0xFFC27A}));

    // ───────────── every tick ─────────────

    /** The key, the walls behind the pictures, and – with other players round – the website. */
    public static void tick() {
        for (Runnable r; (r = LATER.poll()) != null; ) r.run();
        Platform p = Hammer.platform();
        World w = world;
        if (p == null || w == null) return;
        long now = System.currentTimeMillis();
        Game g = p.game();
        key(p, g, now);
        if (!on() || !g.inWorld()) {
            if (drawn.length > 0) drawn = new Mark[0];
            if (!g.inWorld()) where = "";
            return;
        }
        ticks++;
        if (ticks % 5 == 0 || where.isEmpty()) {
            enter(w, g);
            MARKS.removeIf(m -> m.over(now));
            look(w, g, now);
        }
        poll(g, now);
    }

    /** A tap sprays, holding the key opens the picker. */
    private static void key(Platform p, Game g, long now) {
        String id = pl.hammershop.client.api.Keys.SPRAY.id;
        boolean may = on() && g.inWorld() && p.inGameFocus();
        if (may && !keyChecked) {
            keyChecked = true;
            freeKey(p, id);
        }
        if (wantedAt != 0) {
            if (now - wantedAt > 1500 || !on() || !g.inWorld()) wantedAt = 0;
            else if (may) {
                wantedAt = 0;
                spray(now);
            }
        }
        if (p.keyPressed(id) && may && keyDown == 0) keyDown = now;
        if (keyDown == 0) return;
        if (!may) keyDown = 0;
        else if (!p.keyDownNow(id)) {
            keyDown = 0;
            spray(now);
        } else if (now - keyDown >= HOLD_MS) {
            keyDown = 0;
            Hammer.open(new pl.hammershop.client.screens.SpraysScreen());
        }
    }

    /**
     * V is a key other mods like too – voice chat opens its window with it, and then nothing can be sprayed. Once, and only
     * while the player has not picked a key of their own: graffiti moves to a key nobody uses, and the chat says which.
     */
    private static void freeKey(Platform p, String id) {
        Config c = Hammer.config();
        if (c == null || c.sprayKeyMoved) return;
        String[] moved = p.freeKey(id, false);
        if (moved == null) return;
        c.sprayKeyMoved = true;
        c.markDirty();
        p.localChat(Hammer.t("spray.key_moved", moved[2], moved[1], moved[0], p.keyName(pl.hammershop.client.api.Keys.EMOTES.id)));
    }

    /** Which world and dimension this is; another one than before → its own cells. */
    private static void enter(World w, Game g) {
        String d = g.dimension();
        Object l = w.level(), c = w.connection();
        if (l != level.get()) {
            // the same dimension anew or another connection: another server, maybe behind the same address
            boolean other = c != connection.get() || d.equals(dimension);
            if (other && !g.alone()) MARKS.clear(); // what belongs to this one comes from the website
            level = new java.lang.ref.WeakReference<>(l);
            connection = new java.lang.ref.WeakReference<>(c);
        }
        String at = g.worldKey() + "|" + d;
        long h = w.home();
        if (at.equals(where) && h == home) return;
        where = at;
        dimension = d;
        home = h;
        CELLS.clear();
        nextPoll = Math.min(nextPoll, System.currentTimeMillis() + 1500);
    }

    private static String cellAt(Game g, int sx, int sz) {
        return CELLS.computeIfAbsent((long) sx << 32 | sz & 0xFFFFFFFFL, k -> {
            String c = cell(home, g.server(), dimension, sx, sz);
            return c == null ? "" : c;
        });
    }

    /** Picks the nearest pictures of this world and looks at the walls behind them – a few at a time. */
    private static void look(World w, Game g, long now) {
        double cx = g.cameraX(), cy = g.cameraY(), cz = g.cameraZ();
        List<Mark> near = new ArrayList<>();
        for (Mark m : MARKS) {
            if (!m.where.equals(where)) continue;
            double dx = m.x - cx, dy = m.y - cy, dz = m.z - cz;
            m.far = dx * dx + dy * dy + dz * dz;
            if (m.far <= (RANGE + 2) * (RANGE + 2)) near.add(m);
        }
        near.sort((a, b) -> Double.compare(a.far, b.far));
        if (near.size() > MAX_DRAWN) near = near.subList(0, MAX_DRAWN);
        for (Mark m : near) {
            // near ones every quarter of a second, far ones every second
            if (now - m.looked < (m.far < 14 * 14 ? 200 : 900) || !w.loaded((int) Math.floor(m.x), (int) Math.floor(m.z))) continue;
            m.looked = now;
            pieces(m, w);
        }
        for (Mark m : near) {
            int over = 0;
            for (Mark o : near) if (o != m && o.face == m.face && (o.at < m.at || o.at == m.at && o.hashCode() < m.hashCode()) && touch(m, o)) over++;
            m.over = over;
        }
        drawn = near.toArray(new Mark[0]);
    }

    private static boolean touch(Mark a, Mark b) {
        return Math.abs(a.x - b.x) < SIZE && Math.abs(a.y - b.y) < SIZE && Math.abs(a.z - b.z) < SIZE
                && Math.abs(depth(a.face, a.x, a.y, a.z) - depth(b.face, b.x, b.y, b.z)) < 0.01;
    }

    /** The pictures to draw now (none while the module is off); others' only while „Graffiti innych graczy” is on. */
    public static Mark[] drawn() {
        return on() ? drawn : new Mark[0];
    }

    public static boolean shows(Mark m) {
        return m.own || Modules.graffiti.others();
    }

    // ───────────── one's own ─────────────

    /** Sprays the picked picture where the player looks. True when it is on the wall. */
    static boolean spray(long now) {
        Platform p = Hammer.platform();
        World w = world;
        String id = chosen();
        if (p == null || w == null || id == null || !on()) return false;
        if (now - lastOwn < GAP_MS && now >= lastOwn) return false;
        if (!w.look(SPOT)) {
            p.actionBar(Hammer.t("spray.no_wall"));
            return false;
        }
        Game g = p.game();
        enter(w, g);
        int face = (int) SPOT[3];
        double x = SPOT[0], y = SPOT[1], z = SPOT[2];
        double depth = Math.rint(depth(face, x, y, z));
        double hp = p(face, x, y, z), hq = q(face, x, y, z);
        if (Math.abs(depth - depth(face, x, y, z)) > 0.01 || !holds(w, face, (int) Math.floor(hp), (int) Math.floor(hq), depth)) {
            p.actionBar(Hammer.t("spray.not_here"));
            return false;
        }
        int row = (int) Math.floor(hq);
        double cp = fit(hp, c -> holds(w, face, c, row, depth));
        int column = (int) Math.floor(cp);
        double cq = fit(hq, c -> holds(w, face, column, c, depth));
        x = face >= WEST ? depth : cp;
        y = face <= UP ? depth : cq;
        z = face >= WEST ? cp : face <= UP ? cq : depth;
        lastOwn = now;
        int turn = turn(face, g.cameraYaw());
        String cell = cellAt(g, square(x), square(z));
        Mark m = new Mark(id, g.playerUuid(), true, face, turn, x, y, z, where, cell, null, now, now, true);
        // the oldest of one's own goes when there are too many
        for (Mark o : MARKS) if (o.own && o.washedAt == 0 && newer(o.at, now) >= MAX_OWN - 1) o.washedAt = now;
        MARKS.add(m);
        if (Modules.graffiti.sound()) w.hiss(x, y, z, 0.55f, 0.95f + (now % 11) / 100f);
        look(w, g, now);
        Show.mist(m);
        if (!g.alone() && !cell.isEmpty()) send(m);
        return true;
    }

    /** „Zmyj moje graffiti”: all of one's own go, here and for everybody. How many there were. */
    public static int wash() {
        long now = System.currentTimeMillis();
        int n = 0;
        for (Mark m : MARKS) {
            if (!m.own || m.washedAt != 0) continue;
            m.washedAt = now;
            n++;
        }
        Platform p = Hammer.platform();
        if (p != null && p.game().inWorld() && !p.game().alone()) send(null);
        return n;
    }

    /** How many of the player's own are on walls now. */
    public static int mine() {
        long now = System.currentTimeMillis();
        int n = 0;
        for (Mark m : MARKS) if (m.own && m.washedAt == 0 && !m.over(now)) n++;
        return n;
    }

    /** Tells the website: a new one, or (null) all of one's own washed off. */
    private static void send(Mark m) {
        Config c = Hammer.config();
        if (c == null || c.api.isEmpty() || busySend && m != null || System.currentTimeMillis() < quietUntil) return;
        JsonObject body = new JsonObject();
        if (m == null) body.add("spray", JsonNull.INSTANCE);
        else {
            body.addProperty("spray", m.spray);
            body.addProperty("cell", m.cell);
            body.addProperty("x", inside(m.x));
            body.addProperty("y", m.y);
            body.addProperty("z", inside(m.z));
            body.addProperty("face", FACES.get(m.face));
            body.addProperty("turn", m.turn);
        }
        busySend = true;
        try {
            CompletableFuture.runAsync(() -> {
                try {
                    for (int attempt = 0; attempt < 2; attempt++) {
                        HttpRequest req = HttpRequest.newBuilder(URI.create(c.api + "/spray")).timeout(Duration.ofSeconds(8))
                                .header("Accept", "application/json").header("Content-Type", "application/json").header("User-Agent", "HammerClient/" + Hammer.version())
                                .header("X-Hammer-Session", Friends.session()).POST(HttpRequest.BodyPublishers.ofString(body.toString())).build();
                        HttpResponse<String> res = client().sendAsync(req, HttpResponse.BodyHandlers.ofString()).get(10, TimeUnit.SECONDS);
                        if (res.statusCode() == 401 && attempt == 0) {
                            Friends.forgetSession();
                            continue;
                        }
                        if (res.statusCode() == 429) quietUntil = System.currentTimeMillis() + GAP_MS;
                        if (res.statusCode() == 200 && m != null && Json.parse(res.body()) instanceof JsonObject o && o.get("id") instanceof JsonPrimitive id) m.id = id.getAsString();
                        break;
                    }
                } catch (Exception e) {
                    // no website, no sign-in (an offline account): it still shows here
                    quietUntil = System.currentTimeMillis() + 30_000L;
                } finally {
                    busySend = false;
                }
            });
        } catch (RuntimeException | LinkageError e) {
            busySend = false;
        }
    }

    /** The place inside its square, 0 … 64 – all the website gets of x and z. */
    static double inside(double v) {
        return v - square(v) * (double) SQUARE;
    }

    // ───────────── the others' ─────────────

    /** Asks for the graffiti of the squares in sight: every ten seconds, every four while walking into new ones. */
    private static void poll(Game g, long now) {
        if (busyPoll || now < nextPoll) return;
        Config c = Hammer.config();
        if (c == null || c.api.isEmpty() || g.alone() || !Modules.graffiti.others()) return;
        List<String> ask = new ArrayList<>();
        List<int[]> squares = new ArrayList<>();
        int hx = square(g.x()), hz = square(g.z());
        // the square stood in first, then the ones round it that are in sight
        for (int ring = 0; ring <= 1; ring++) {
            for (int dz = -1; dz <= 1; dz++) {
                for (int dx = -1; dx <= 1; dx++) {
                    if (Math.max(Math.abs(dx), Math.abs(dz)) != ring || ask.size() >= MAX_CELLS) continue;
                    int sx = hx + dx, sz = hz + dz;
                    if (away(g.x(), sx) > RANGE || away(g.z(), sz) > RANGE) continue;
                    String cell = cellAt(g, sx, sz);
                    if (cell.isEmpty()) return;
                    ask.add(cell);
                    squares.add(new int[] {sx, sz});
                }
            }
        }
        String query = String.join(",", ask);
        if (query.equals(asked) && now - askedAt < 10_000L) {
            nextPoll = now + 500;
            return;
        }
        asked = query;
        askedAt = now;
        nextPoll = now + 4000;
        busyPoll = true;
        String at = where;
        String me = g.playerUuid();
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(c.api + "/sprays?cells=" + query)).timeout(Duration.ofSeconds(6))
                    .header("Accept", "application/json").header("User-Agent", "HammerClient/" + Hammer.version()).GET().build();
            client().sendAsync(req, HttpResponse.BodyHandlers.ofString()).orTimeout(8, TimeUnit.SECONDS).whenComplete((res, err) -> {
                try {
                    if (err != null || res.statusCode() != 200) throw new IllegalStateException(err != null ? String.valueOf(err.getMessage()) : "HTTP " + res.statusCode());
                    JsonObject answer = Json.parse(res.body()).getAsJsonObject();
                    LATER.add(() -> accept(ask, squares, answer, at, me, System.currentTimeMillis()));
                } catch (RuntimeException e) {
                    nextPoll = System.currentTimeMillis() + 30_000L; // the website is unreachable or slow: ask again later
                } finally {
                    busyPoll = false;
                }
            });
        } catch (RuntimeException e) {
            busyPoll = false;
            nextPoll = now + 30_000L;
        } catch (LinkageError e) {
            busyPoll = false;
            nextPoll = Long.MAX_VALUE;
        }
    }

    /** How far the square `s` is along one axis (0 when stood in). */
    private static double away(double v, int s) {
        double a = s * (double) SQUARE, b = a + SQUARE;
        return v < a ? a - v : v > b ? v - b : 0;
    }

    /**
     * The website's answer { sprays: [{ id, by, spray, cell, x, y, z, face, turn, ago }] }: new ones appear, ones gone from
     * these cells (washed off, too old) go; one's own (after a new start of the game) come back. A picture this version
     * does not know is left out.
     */
    static void accept(List<String> cells, List<int[]> squares, JsonObject answer, String place, String me, long now) {
        if (!(answer.get("sprays") instanceof JsonArray list)) return;
        List<String> there = new ArrayList<>();
        int taken = 0;
        for (JsonElement e : list) {
            if (!(e instanceof JsonObject o) || ++taken > MAX_KEPT) continue;
            String id = text(o, "id"), spray = Styles.valid(Styles.SPRAY, text(o, "spray")), by = text(o, "by");
            int at = cells.indexOf(text(o, "cell"));
            int face = FACES.indexOf(text(o, "face"));
            double x = number(o, "x"), y = number(o, "y"), z = number(o, "z"), ago = number(o, "ago"), turn = number(o, "turn");
            if (id.isEmpty() || spray == null || at < 0 || face < 0 || !(x >= 0 && x <= SQUARE && z >= 0 && z <= SQUARE && Math.abs(y) <= 4096 && ago >= 0 && turn >= 0 && turn <= 3)) continue;
            there.add(id);
            if (known(id)) continue;
            x += squares.get(at)[0] * (double) SQUARE;
            z += squares.get(at)[1] * (double) SQUARE;
            boolean own = !by.isEmpty() && by.equals(me);
            if (own) {
                Mark mine = same(place, face, x, y, z);
                if (mine != null) {
                    mine.id = id;
                    continue;
                }
            }
            if (ago >= LIFE_MS || MARKS.size() >= MAX_KEPT) continue;
            // the website may still hold an old one of one's own that already made room here (it refused or never got the newest)
            if (own && newer(now - (long) ago, now) >= MAX_OWN) continue;
            // sprayed a moment ago: it sprays in before our eyes too
            MARKS.add(new Mark(spray, by, own, face, (int) turn, x, y, z, place, cells.get(at), id, now - (long) ago, now, ago < 12_000));
        }
        for (Mark m : MARKS) {
            // one's own just sprayed may not be there yet: it goes by its own clock
            if (m.washedAt == 0 && m.id != null && !(m.own && now - m.at < 5000) && m.where.equals(place) && cells.contains(m.cell) && !there.contains(m.id)) m.washedAt = now;
        }
    }

    /** How many of one's own on the walls were sprayed after that. */
    private static int newer(long at, long now) {
        int n = 0;
        for (Mark m : MARKS) if (m.own && m.washedAt == 0 && !m.over(now) && m.at > at) n++;
        return n;
    }

    private static boolean known(String id) {
        for (Mark m : MARKS) if (id.equals(m.id)) return true;
        return false;
    }

    /** One's own that is already on that spot (its id was not known yet). */
    private static Mark same(String place, int face, double x, double y, double z) {
        for (Mark m : MARKS) {
            if (m.own && m.id == null && m.face == face && m.where.equals(place) && Math.abs(m.x - x) < 0.02 && Math.abs(m.y - y) < 0.02 && Math.abs(m.z - z) < 0.02) return m;
        }
        return null;
    }

    private static String text(JsonObject o, String key) {
        return o.get(key) instanceof JsonPrimitive v && v.isString() ? v.getAsString() : "";
    }

    private static double number(JsonObject o, String key) {
        return o.get(key) instanceof JsonPrimitive v && v.isNumber() ? v.getAsDouble() : Double.NaN;
    }

    private static HttpClient client() {
        if (http == null) http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
        return http;
    }

    /** Everything kept (the tests look at it). */
    static List<Mark> marks() {
        return MARKS;
    }

    /** Forgets everything (the tests start clean). */
    public static void clear() {
        MARKS.clear();
        drawn = new Mark[0];
        LATER.clear();
        CELLS.clear();
        where = "";
        dimension = "";
        level.clear();
        connection.clear();
        lastOwn = 0;
        keyDown = 0;
        wantedAt = 0;
        keyChecked = false;
        nextPoll = 0;
        quietUntil = 0;
        asked = "";
    }
}
