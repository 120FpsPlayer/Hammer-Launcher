package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.feature.PlanModule;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Stream;

/**
 * „Hologram budowli”: a building from a file ({@link Plan}) shown in the world as see-through blocks – where to set what. It is
 * a drawing on the player's own screen: the player sets every block by hand, nothing is clicked, sent or placed for them.
 *
 * <p><b>It never tells what one does not see.</b> The ghosts and the red frames of wrong blocks are drawn with depth, so whatever is
 * covered stays covered; and nowhere is there a number of „how many are right already” – for a plan made of ore, buried in the ground,
 * that number would be an x-ray. For the same reason a piece of the world can be saved as a plan only in one's own world or in creative.
 *
 * <p>The world round the player is cut into cubes of 16; each keeps its finished corners and is looked at again now and then –
 * at most two a tick, the ones being built at first – so a plan of a hundred thousand blocks costs a frame next to nothing.
 */
public final class Plans {
    /** What the plan asks about the game's blocks. States are the game's own objects; the core only hands them back. */
    public interface World {
        /** „minecraft:oak_stairs[facing=east]” → the game's block, null when this version has none like it. */
        Object parse(String state);

        /** „minecraft:oak_stairs[facing=east]” of a block in the world. */
        String describe(Object state);

        Object turn(Object state, int quarters, boolean mirrored);

        /** The block there; null where the world is not loaded. */
        Object at(int x, int y, int z);

        /** Nothing stands there: air, grass, water – a block can be set. */
        boolean open(Object there);

        /** The block of the plan is there (connections of fences and the like do not count). */
        boolean same(Object plan, Object there);

        /** The boxes a block is made of, in blocks: {x0, y0, z0, x1, y1, z1} each. */
        float[] boxes(Object state);

        /** Where its picture is in the block atlas: {u0, v0, u1, v1}. */
        float[] sprite(Object state);

        /** RGB the picture is coloured with (grass, leaves), 0xFFFFFF for none. */
        int tint(Object state);

        /** Its name in the game's language. */
        String name(Object state);

        /** This player may save a piece of this world: their own one, or creative mode. */
        boolean mayCopy();

        int dataVersion();
    }

    public static volatile World world;

    /** Everything about one kind of block of the plan, asked once. */
    static final class Kind {
        final Object state;
        final float[] boxes;
        final boolean full;
        final float[] uv;
        final int tint;
        final String name;

        Kind(World w, Object state, String written) {
            this.state = state;
            float[] b = state == null ? new float[0] : w.boxes(state);
            boxes = b.length > 0 ? b : new float[] {0.3f, 0, 0.3f, 0.7f, 0.4f, 0.7f};
            full = boxes.length == 6 && boxes[0] <= 0 && boxes[1] <= 0 && boxes[2] <= 0 && boxes[3] >= 1 && boxes[4] >= 1 && boxes[5] >= 1;
            uv = state == null ? null : w.sprite(state);
            tint = state == null ? 0xFFFFFF : w.tint(state);
            name = state == null ? written.replaceFirst("\\[.*", "") : w.name(state);
        }
    }

    /** One cube of 16 blocks: the corners of its ghosts (x, y, z, u, v) with colours, and the boxes of what is wrong. */
    public static final class Section {
        public final int x, y, z; // its corner in the world
        public float[] corners = new float[0];
        public int[] colors = new int[0];
        public int vertices;
        /** Wrong blocks: their corner in the cube, three numbers each. */
        public byte[] wrong = new byte[0];
        public int wrongs;
        long builtAt = -1;
        double far;

        Section(int x, int y, int z) {
            this.x = x;
            this.y = y;
            this.z = z;
        }
    }

    /** Where a plan stands and how it is shown – kept in config/hammerclient/plans.json. */
    static final class Placed {
        String file = "";
        String world = "";
        String dimension = "";
        int x, y, z;
        int turn;
        boolean mirrored;
        /** 0 all of it, 1 up to a layer, 2 one layer only. */
        int mode;
        int layer;
    }

    public static final int ALL = 0, UP_TO = 1, ONE = 2;
    /** Folders builders already use: Litematica's own, beside „saves” and „mods”. */
    public static final String FOLDER = "schematics";
    private static final int LIST_MAX = 400;
    private static final long FILE_MAX = 32L * 1024 * 1024;
    /** A piece of the world saved as a plan may be this big. */
    public static final int COPY_MAX = 1_500_000;

    private static Plan source; // as read
    private static Plan plan; // turned as placed
    private static Kind[] kinds = new Kind[0];
    private static Placed placed;
    private static boolean visible = true;
    private static final Map<Long, Section> SECTIONS = new HashMap<>();
    private static List<Section> order = List.of();
    private static long ticks;
    private static int listX = Integer.MIN_VALUE, listY, listZ;
    private static volatile String error = "";
    private static volatile boolean loading;
    private static boolean restored;
    /** Tests: files are read at once. */
    public static boolean direct;

    private Plans() {
    }

    public static boolean on() {
        return Modules.plans != null && Modules.plans.enabled() && world != null;
    }

    public static Plan plan() {
        return plan;
    }

    /** The file of the plan that is shown, „” when there is none. */
    public static String shownFile() {
        return plan == null || placed == null ? "" : placed.file;
    }

    /** The switch: also in another world than the plan's. */
    public static boolean isVisible() {
        return visible;
    }

    public static boolean loading() {
        return loading;
    }

    /** Why the last file could not be shown (a key of the language file), „” when it could. */
    public static String error() {
        return error;
    }

    public static void visible(boolean on) {
        visible = on;
    }

    /** The plan stands in the world and the dimension the player is in now. */
    static boolean here() {
        Platform p = Hammer.platform();
        if (plan == null || placed == null || p == null || !p.game().inWorld()) return false;
        return placed.world.equals(p.game().worldKey()) && placed.dimension.equals(p.game().dimension());
    }

    // ───────────── files ─────────────

    public static Path folder() {
        Path config = Hammer.platform().configDir();
        Path game = config.toAbsolutePath().getParent();
        return (game == null ? config : game).resolve(FOLDER);
    }

    /** The plans in the folder and the folders in it, newest first; names with „/” as they lie there. */
    public static List<String> files() {
        Path root = folder();
        if (!Files.isDirectory(root)) return List.of();
        List<Path> found = new ArrayList<>();
        try (Stream<Path> all = Files.walk(root, 4)) {
            all.filter(p -> p.getFileName().toString().toLowerCase(Locale.ROOT).matches(".*\\.(litematic|schem|nbt|schematic)") && Files.isRegularFile(p)).limit(LIST_MAX).forEach(found::add);
        } catch (IOException | RuntimeException e) {
            return List.of();
        }
        Map<Path, Long> when = new HashMap<>();
        for (Path p : found) {
            try {
                when.put(p, Files.getLastModifiedTime(p).toMillis());
            } catch (IOException e) {
                when.put(p, 0L);
            }
        }
        found.sort(Comparator.comparing((Path p) -> -when.get(p)));
        List<String> out = new ArrayList<>();
        for (Path p : found) out.add(root.relativize(p).toString().replace('\\', '/'));
        return out;
    }

    /** Reads a plan and shows it with its corner at (x, y, z) – or where `at` says. */
    static void load(String file, Placed at) {
        if (world == null || loading) return;
        Path path = folder().resolve(file).normalize();
        if (!path.startsWith(folder().normalize())) return;
        loading = true;
        error = "";
        Runnable job = () -> {
            Plan read = null;
            String why = "";
            try {
                if (Files.size(path) > FILE_MAX) why = "plans.error.big";
                else read = Plan.read(path.getFileName().toString(), Files.readAllBytes(path));
            } catch (Plan.Unreadable e) {
                why = e.key;
                Log.info("Hologram: " + e.getMessage());
            } catch (IOException | RuntimeException | OutOfMemoryError e) {
                why = "plans.error.broken";
                Log.info("Hologram: " + e);
            }
            Plan got = read;
            String said = why;
            DONE.add(() -> {
                loading = false;
                error = said;
                if (got == null) return;
                source = got;
                placed = at;
                visible = true;
                turnTo(at.turn, at.mirrored);
                if (at.layer >= plan.h) at.layer = plan.h - 1;
                save();
            });
        };
        if (direct) {
            job.run();
            drain();
        } else {
            Thread t = new Thread(job, "Hammer Client Plan");
            t.setDaemon(true);
            t.start();
        }
    }

    private static final java.util.concurrent.ConcurrentLinkedQueue<Runnable> DONE = new java.util.concurrent.ConcurrentLinkedQueue<>();

    private static void drain() {
        for (Runnable r = DONE.poll(); r != null; r = DONE.poll()) r.run();
    }

    /** „Pokaż”: the plan stands in front of the player, on the block they look at (or at their feet). */
    public static void show(String file) {
        Platform p = Hammer.platform();
        Game g = p.game();
        if (!g.inWorld()) return;
        Placed at = new Placed();
        at.file = file;
        at.world = g.worldKey();
        at.dimension = g.dimension();
        int[] spot = here(p);
        at.x = spot[0];
        at.y = spot[1];
        at.z = spot[2];
        load(file, at);
    }

    /** The place in front of the block looked at, or the player's own. */
    private static int[] here(Platform p) {
        int[] b = new int[6];
        if (p.aimedBlock(b, 48)) return new int[] {b[0] + b[3], b[1] + b[4], b[2] + b[5]};
        Game g = p.game();
        return new int[] {(int) Math.floor(g.x()), (int) Math.floor(g.y()), (int) Math.floor(g.z())};
    }

    /** The shown plan moves to the place the player looks at now. */
    public static void bringHere() {
        Platform p = Hammer.platform();
        if (placed == null || !p.game().inWorld()) return;
        int[] spot = here(p);
        placed.world = p.game().worldKey();
        placed.dimension = p.game().dimension();
        place(spot[0], spot[1], spot[2]);
    }

    public static void move(int dx, int dy, int dz) {
        if (placed != null) place(placed.x + dx, placed.y + dy, placed.z + dz);
    }

    private static void place(int x, int y, int z) {
        placed.x = x;
        placed.y = y;
        placed.z = z;
        rebuild();
        save();
    }

    /** A quarter turn clockwise. */
    public static void turn() {
        if (placed == null) return;
        turnTo((placed.turn + 1) & 3, placed.mirrored);
        save();
    }

    public static void mirror() {
        if (placed == null) return;
        turnTo(placed.turn, !placed.mirrored);
        save();
    }

    private static void turnTo(int turn, boolean mirrored) {
        placed.turn = turn & 3;
        placed.mirrored = mirrored;
        World w = world;
        plan = source.turned(placed.turn, mirrored);
        kinds = new Kind[plan.palette.length];
        for (int i = 1; i < kinds.length; i++) {
            Object s = w.parse(plan.palette[i]);
            kinds[i] = new Kind(w, s == null ? null : w.turn(s, placed.turn, mirrored), plan.palette[i]);
        }
        rebuild();
    }

    /** Which layers are shown: {@link #ALL}, {@link #UP_TO} or {@link #ONE}, counted from the bottom of the plan. */
    public static void layers(int mode, int layer) {
        if (placed == null || plan == null) return;
        placed.mode = Math.max(0, Math.min(2, mode));
        placed.layer = Math.max(0, Math.min(plan.h - 1, layer));
        rebuild();
        save();
    }

    public static int mode() {
        return placed == null ? ALL : placed.mode;
    }

    public static int layer() {
        return placed == null ? 0 : placed.layer;
    }

    public static void close() {
        source = plan = null;
        placed = null;
        kinds = new Kind[0];
        rebuild();
        save();
    }

    private static void rebuild() {
        SECTIONS.clear();
        order = List.of();
        listX = Integer.MIN_VALUE;
    }

    /** What the building is made of: {name, how many}, the most first. */
    public static List<Map.Entry<String, Integer>> materials() {
        if (plan == null) return List.of();
        int[] n = plan.counts();
        Map<String, Integer> by = new HashMap<>();
        for (int i = 1; i < n.length; i++) if (n[i] > 0 && kinds[i] != null) by.merge(kinds[i].name, n[i], Integer::sum);
        List<Map.Entry<String, Integer>> out = new ArrayList<>(by.entrySet());
        out.sort(Map.Entry.<String, Integer>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()));
        return out;
    }

    /** Blocks of the plan this version of the game does not know. */
    public static int unknown() {
        int n = 0;
        for (int i = 1; i < kinds.length; i++) if (kinds[i] != null && kinds[i].state == null) n++;
        return n;
    }

    /** A block that is called something else in another version of the game, or null. */
    public static String other(String id) {
        String s = id.startsWith("minecraft:") ? id.substring(10) : id;
        return switch (s) {
            case "grass" -> "minecraft:short_grass";
            case "short_grass" -> "minecraft:grass";
            case "grass_path" -> "minecraft:dirt_path";
            case "dirt_path" -> "minecraft:grass_path";
            case "chain" -> "minecraft:iron_chain";
            case "iron_chain" -> "minecraft:chain";
            case "sign" -> "minecraft:oak_sign";
            case "wall_sign" -> "minecraft:oak_wall_sign";
            default -> null;
        };
    }

    /** The colour the game lays over a grey picture – the plains' green for grass and leaves, the water's blue. */
    public static int tint(String block) {
        if (block.equals("water") || block.equals("water_cauldron")) return 0x3F76E4;
        if (block.equals("grass_block")) return 0xA6D67A; // (its picture here is the earth under it)
        if (block.equals("spruce_leaves")) return 0x619961;
        if (block.equals("birch_leaves")) return 0x80A755;
        if (block.endsWith("_leaves")) return block.startsWith("cherry") || block.contains("azalea") || block.startsWith("pale_oak") ? 0xFFFFFF : 0x77AB2F;
        if (block.equals("vine") || block.equals("lily_pad") || block.equals("sugar_cane")) return 0x77AB2F;
        if (block.endsWith("grass") && !block.equals("seagrass") || block.endsWith("fern") || block.equals("bush")) return 0x91BD59;
        if (block.equals("redstone_wire")) return 0xD01A08;
        return 0xFFFFFF;
    }

    // ───────────── a piece of the world as a plan ─────────────

    /** Saves the box between two blocks as a .schem in the folder → a key of the language file saying what came of it. */
    public static String copy(int[] a, int[] b, String name) {
        World w = world;
        if (w == null) return "plans.copy.failed";
        if (!w.mayCopy()) return "plans.copy.not_here";
        int x0 = Math.min(a[0], b[0]), y0 = Math.min(a[1], b[1]), z0 = Math.min(a[2], b[2]);
        int x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), z1 = Math.max(a[2], b[2]);
        long wide = x1 - x0 + 1L, high = y1 - y0 + 1L, deep = z1 - z0 + 1L;
        if (wide > Plan.MAX_SIDE || high > Plan.MAX_SIDE || deep > Plan.MAX_SIDE || wide * high * deep > COPY_MAX) return "plans.copy.big";
        List<String> names = new ArrayList<>(List.of(Plan.AIR));
        Map<Object, Integer> known = new java.util.IdentityHashMap<>();
        char[] cells = new char[(int) (wide * high * deep)];
        int i = 0, blocks = 0;
        for (int y = y0; y <= y1; y++) for (int z = z0; z <= z1; z++) for (int x = x0; x <= x1; x++, i++) {
            Object s = w.at(x, y, z);
            if (s == null) return "plans.copy.far";
            Integer k = known.get(s);
            if (k == null) {
                String said = w.describe(s);
                k = Plan.nothing(said) ? 0 : names.size();
                if (k > 0) names.add(said);
                known.put(s, k);
            }
            cells[i] = (char) (int) k;
            if (k > 0) blocks++;
        }
        if (blocks == 0) return "plans.copy.empty";
        String file = clean(name);
        try {
            Path dir = folder();
            Files.createDirectories(dir);
            Path to = dir.resolve(file + ".schem");
            for (int n = 2; Files.exists(to); n++) to = dir.resolve(file + " " + n + ".schem");
            Files.write(to, new Plan(file, (int) wide, (int) high, (int) deep, names.toArray(new String[0]), cells).schem(w.dataVersion()));
            copied = to.getFileName().toString();
            return "plans.copy.done";
        } catch (IOException | RuntimeException e) {
            Log.warn("Nie udało się zapisać budowli", e);
            return "plans.copy.failed";
        }
    }

    private static String copied = "";

    /** The file the last {@link #copy} made. */
    public static String copied() {
        return copied;
    }

    static String clean(String name) {
        String s = name == null ? "" : name.replaceAll("[^\\p{L}\\p{N} _.()+-]", "").replaceAll("^[. ]+|[. ]+$", "").trim();
        return s.isEmpty() ? "Budowla" : s.length() > 60 ? s.substring(0, 60).trim() : s;
    }

    // ───────────── every tick ─────────────

    public static void tick() {
        Platform p = Hammer.platform();
        drain();
        ticks++;
        if (p == null || !on()) return;
        Game g = p.game();
        if (!g.inWorld()) {
            rebuild();
            return;
        }
        if (!restored) restore(g);
        if (plan == null || !here()) {
            if (!SECTIONS.isEmpty()) rebuild();
            return;
        }
        if (p.inGameFocus()) {
            boolean up = p.keyPressed(Keys.PLAN_UP.id), down = p.keyPressed(Keys.PLAN_DOWN.id);
            if (up != down) {
                if (placed.mode == ALL) layers(UP_TO, up ? 0 : plan.h - 1);
                else layers(placed.mode, placed.layer + (up ? 1 : -1));
                p.actionBar(Lang.t("plans.layer.bar", placed.layer + 1, plan.h));
            }
        }
        if (!visible) return;
        int px = (int) Math.floor(g.x()), py = (int) Math.floor(g.y()), pz = (int) Math.floor(g.z());
        if (listX == Integer.MIN_VALUE || Math.abs(px - listX) + Math.abs(py - listY) + Math.abs(pz - listZ) > 6) sections(px, py, pz);
        // the cube the player works in first, then the one that was looked at longest ago
        int[] aim = new int[6];
        if ((p.mouseHeld(1) || p.mouseHeld(0) || ticks % 5 == 0) && p.aimedBlock(aim, 6)) {
            refresh(aim[0], aim[1], aim[2]);
            if (((aim[0] + aim[3]) >> 4) != aim[0] >> 4 || ((aim[1] + aim[4]) >> 4) != aim[1] >> 4 || ((aim[2] + aim[5]) >> 4) != aim[2] >> 4) refresh(aim[0] + aim[3], aim[1] + aim[4], aim[2] + aim[5]);
        }
        Section oldest = null, never = null;
        for (Section s : order) {
            if (s.builtAt < 0) {
                never = s;
                break; // (the list goes from near to far)
            }
            if (oldest == null || s.builtAt < oldest.builtAt) oldest = s;
        }
        for (int i = 0; i < 3 && never != null; i++) {
            build(never);
            never = null;
            for (Section s : order) {
                if (s.builtAt < 0) {
                    never = s;
                    break;
                }
            }
        }
        if (never == null && oldest != null && ticks - oldest.builtAt > 20) build(oldest);
    }

    private static void refresh(int x, int y, int z) {
        Section s = SECTIONS.get(key(x >> 4, y >> 4, z >> 4));
        if (s != null) build(s);
    }

    private static long key(int x, int y, int z) {
        return (x & 0x3FFFFFL) << 42 | (z & 0x3FFFFFL) << 20 | y & 0xFFFFFL;
    }

    /** The cubes of the plan round the player, near ones first; those that stay keep what they are. */
    private static void sections(int px, int py, int pz) {
        listX = px;
        listY = py;
        listZ = pz;
        int r = Modules.plans.range();
        int low = placed.mode == ONE ? placed.layer : 0, high = placed.mode == ALL ? plan.h - 1 : placed.layer;
        int x0 = Math.max(placed.x, px - r) >> 4, x1 = Math.min(placed.x + plan.w - 1, px + r) >> 4;
        int y0 = Math.max(placed.y + low, py - r) >> 4, y1 = Math.min(placed.y + high, py + r) >> 4;
        int z0 = Math.max(placed.z, pz - r) >> 4, z1 = Math.min(placed.z + plan.l - 1, pz + r) >> 4;
        List<Section> next = new ArrayList<>();
        Map<Long, Section> kept = new HashMap<>();
        for (int y = y0; y <= y1; y++) for (int z = z0; z <= z1; z++) for (int x = x0; x <= x1; x++) {
            long k = key(x, y, z);
            Section s = SECTIONS.get(k);
            if (s == null) s = new Section(x << 4, y << 4, z << 4);
            double dx = s.x + 8 - px, dy = s.y + 8 - py, dz = s.z + 8 - pz;
            s.far = dx * dx + dy * dy + dz * dz;
            kept.put(k, s);
            next.add(s);
        }
        next.sort(Comparator.comparingDouble(s -> s.far));
        SECTIONS.clear();
        SECTIONS.putAll(kept);
        order = next;
    }

    private static final float[] SHADE = {0.55f, 1f, 0.82f, 0.82f, 0.68f, 0.68f}; // down, up, north, south, west, east
    private static final int[][] SIDE = {{0, -1, 0}, {0, 1, 0}, {0, 0, -1}, {0, 0, 1}, {-1, 0, 0}, {1, 0, 0}};
    /** The ghosts are a hair smaller than blocks, the frames of wrong ones a hair bigger: nothing fights for one place. */
    private static final float IN = 0.004f;
    private static float[] room = new float[4096 * 5];
    private static int[] tones = new int[4096];

    private static void build(Section s) {
        World w = world;
        s.builtAt = ticks;
        int n = 0, wrong = 0;
        byte[] bad = null;
        int low = placed.mode == ONE ? placed.layer : 0, high = placed.mode == ALL ? plan.h - 1 : placed.layer;
        for (int cy = 0; cy < 16; cy++) {
            int py = s.y + cy - placed.y;
            if (py < low || py > high) continue;
            for (int cz = 0; cz < 16; cz++) {
                int pz = s.z + cz - placed.z;
                if (pz < 0 || pz >= plan.l) continue;
                for (int cx = 0; cx < 16; cx++) {
                    int px = s.x + cx - placed.x;
                    if (px < 0 || px >= plan.w) continue;
                    int k = plan.cells[px + pz * plan.w + py * plan.w * plan.l];
                    if (k == 0) continue;
                    Kind kind = kinds[k];
                    Object there = w.at(s.x + cx, s.y + cy, s.z + cz);
                    if (there == null || kind.state != null && w.same(kind.state, there)) continue;
                    if (!w.open(there)) {
                        if (bad == null) bad = new byte[16 * 3];
                        if (wrong * 3 >= bad.length) bad = Arrays.copyOf(bad, bad.length * 2);
                        bad[wrong * 3] = (byte) cx;
                        bad[wrong * 3 + 1] = (byte) cy;
                        bad[wrong * 3 + 2] = (byte) cz;
                        wrong++;
                        continue;
                    }
                    for (int b = 0; b + 5 < kind.boxes.length; b += 6) for (int f = 0; f < 6; f++) {
                        if (kind.full) {
                            // between two ghosts of whole blocks there is nothing to see
                            int[] side = SIDE[f];
                            int o = py + side[1] < low || py + side[1] > high ? 0 : plan.at(px + side[0], py + side[1], pz + side[2]);
                            if (o != 0 && kinds[o].full) continue;
                        }
                        if ((n + 4) * 5 > room.length) {
                            room = Arrays.copyOf(room, room.length * 2);
                            tones = Arrays.copyOf(tones, tones.length * 2);
                        }
                        face(kind, b, f, cx, cy, cz, n);
                        n += 4;
                    }
                }
            }
        }
        s.corners = Arrays.copyOf(room, n * 5);
        s.colors = Arrays.copyOf(tones, n);
        s.vertices = n;
        s.wrong = bad == null ? new byte[0] : bad;
        s.wrongs = wrong;
    }

    /** One side of one box: four corners, counted against the clock as seen from outside. */
    private static void face(Kind k, int b, int f, int cx, int cy, int cz, int n) {
        float x0 = k.boxes[b] + IN, y0 = k.boxes[b + 1] + IN, z0 = k.boxes[b + 2] + IN, x1 = k.boxes[b + 3] - IN, y1 = k.boxes[b + 4] - IN, z1 = k.boxes[b + 5] - IN;
        float[][] c = switch (f) {
            case 0 -> new float[][] {{x0, y0, z0}, {x1, y0, z0}, {x1, y0, z1}, {x0, y0, z1}};
            case 1 -> new float[][] {{x0, y1, z1}, {x1, y1, z1}, {x1, y1, z0}, {x0, y1, z0}};
            case 2 -> new float[][] {{x1, y0, z0}, {x0, y0, z0}, {x0, y1, z0}, {x1, y1, z0}};
            case 3 -> new float[][] {{x0, y0, z1}, {x1, y0, z1}, {x1, y1, z1}, {x0, y1, z1}};
            case 4 -> new float[][] {{x0, y0, z0}, {x0, y0, z1}, {x0, y1, z1}, {x0, y1, z0}};
            default -> new float[][] {{x1, y0, z1}, {x1, y0, z0}, {x1, y1, z0}, {x1, y1, z1}};
        };
        float shade = SHADE[f];
        int rgb = k.state == null ? 0xFF6BD6 : k.tint; // a block this game does not know: bright pink
        int tone = 0xFF000000 | Math.round((rgb >> 16 & 255) * shade) << 16 | Math.round((rgb >> 8 & 255) * shade) << 8 | Math.round((rgb & 255) * shade);
        for (int i = 0; i < 4; i++) {
            float[] v = c[i];
            float u = clamp(f < 4 ? v[0] : v[2]), t = clamp(f < 2 ? v[2] : 1 - v[1]);
            int at = (n + i) * 5;
            room[at] = cx + v[0];
            room[at + 1] = cy + v[1];
            room[at + 2] = cz + v[2];
            room[at + 3] = k.uv == null ? 0 : k.uv[0] + (k.uv[2] - k.uv[0]) * u;
            room[at + 4] = k.uv == null ? 0 : k.uv[1] + (k.uv[3] - k.uv[1]) * t;
            tones[n + i] = tone;
        }
    }

    private static float clamp(float v) {
        return v < 0 ? 0 : v > 1 ? 1 : v;
    }

    // ───────────── for the drawing ─────────────

    /** The cubes to draw now, near ones first, at most `most` corners in all; nothing behind the camera. */
    public static List<Section> frame(double camX, double camY, double camZ, float yaw, float pitch, int most) {
        if (!visible || order.isEmpty() || plan == null || !on() || !here()) return List.of();
        double y = Math.toRadians(yaw), p = Math.toRadians(pitch);
        double lx = -Math.sin(y) * Math.cos(p), ly = -Math.sin(p), lz = Math.cos(y) * Math.cos(p);
        List<Section> out = new ArrayList<>();
        int n = 0;
        for (Section s : order) {
            if (s.vertices == 0 && s.wrongs == 0) continue;
            double dx = s.x + 8 - camX, dy = s.y + 8 - camY, dz = s.z + 8 - camZ;
            if (dx * lx + dy * ly + dz * lz < -14) continue;
            if (n + s.vertices > most && n > 0) break;
            n += s.vertices;
            out.add(s);
        }
        return out;
    }

    /** The plan's own box in the world {x0, y0, z0, x1, y1, z1}, or null. */
    public static int[] box() {
        if (!visible || plan == null || !on() || !here()) return null;
        return new int[] {placed.x, placed.y, placed.z, placed.x + plan.w, placed.y + plan.h, placed.z + plan.l};
    }

    /** How strongly the ghosts are drawn now, 0–255: they breathe a little, so they are never taken for blocks. */
    public static int strength(long now) {
        PlanModule m = Modules.plans;
        float a = m == null ? 0.6f : m.strength();
        if (Hammer.animations()) a *= 0.9f + 0.1f * (float) Math.sin(now % 4000 / 4000.0 * Math.PI * 2);
        return Math.round(255 * a);
    }

    // ───────────── kept between games ─────────────

    private static Path file() {
        return Hammer.platform().configDir().resolve("hammerclient").resolve("plans.json");
    }

    private static void save() {
        Path file = file();
        try {
            if (placed == null) {
                Files.deleteIfExists(file);
                return;
            }
            JsonObject o = new JsonObject();
            o.addProperty("file", placed.file);
            o.addProperty("world", placed.world);
            o.addProperty("dimension", placed.dimension);
            o.addProperty("x", placed.x);
            o.addProperty("y", placed.y);
            o.addProperty("z", placed.z);
            o.addProperty("turn", placed.turn);
            o.addProperty("mirrored", placed.mirrored);
            o.addProperty("mode", placed.mode);
            o.addProperty("layer", placed.layer);
            Files.createDirectories(file.getParent());
            Files.write(file, o.toString().getBytes(StandardCharsets.UTF_8));
        } catch (IOException | RuntimeException e) {
            Log.info("Hologram: nie zapisano miejsca (" + e + ")");
        }
    }

    /** The plan that stood in this world when the game was closed comes back. */
    private static void restore(Game g) {
        restored = true;
        try {
            Path file = file();
            if (!Files.isRegularFile(file)) return;
            JsonElement e = Json.parse(new String(Files.readAllBytes(file), StandardCharsets.UTF_8));
            if (!(e instanceof JsonObject o)) return;
            Placed at = new Placed();
            at.file = o.get("file").getAsString();
            at.world = o.get("world").getAsString();
            at.dimension = o.get("dimension").getAsString();
            at.x = o.get("x").getAsInt();
            at.y = o.get("y").getAsInt();
            at.z = o.get("z").getAsInt();
            at.turn = o.get("turn").getAsInt();
            at.mirrored = o.get("mirrored").getAsBoolean();
            at.mode = o.get("mode").getAsInt();
            at.layer = o.get("layer").getAsInt();
            if (at.file.isEmpty() || !Files.isRegularFile(folder().resolve(at.file))) return;
            load(at.file, at);
            error = "";
        } catch (IOException | RuntimeException e) {
            // a file edited by hand: nothing comes back
        }
    }

    /** Tests start clean. */
    public static void reset() {
        source = plan = null;
        placed = null;
        kinds = new Kind[0];
        visible = true;
        loading = false;
        restored = false;
        error = copied = "";
        ticks = 0;
        DONE.clear();
        rebuild();
    }
}
