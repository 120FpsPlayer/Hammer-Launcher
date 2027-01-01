package pl.hammershop.client.core;

import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Platform;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.DataFormatException;
import java.util.zip.Deflater;
import java.util.zip.Inflater;

/**
 * The world map's memory: what the land looks like from above wherever the player has been, in tiles of
 * {@link #TILE} × {@link #TILE} blocks per world and dimension. It reads only chunks the game already loaded around
 * the player (as the minimap does) and, when wanted, keeps them on disk in config/hammerclient/worldmap so the map
 * stays filled next time. Everything runs on the render thread except packing and writing files. Under the Nether's roof it
 * shows only the ground of caves the player can get to ({@link CaveSight}); what was seen once stays on the map.
 */
public final class WorldMap {
    public static final int TILE = 128;
    /** A column not read yet. */
    static final int UNKNOWN = 0x80000000;
    /** Chunks this far around the player are read (fewer when the game loads fewer). */
    private static final int RADIUS = 12;
    /** Time the map may spend reading blocks per frame. */
    private static final long BUDGET_NS = 700_000L;
    /** A chunk read this recently is not read again (blocks change rarely); an unloaded one is tried again sooner. */
    private static final long RESCAN_MS = 20_000L;
    private static final long RETRY_MS = 3_000L;
    /** Under the Nether's roof a chunk is only copied from what the search has found by then: soon again. */
    private static final long CAVE_MS = 1_000L;
    /** Tiles kept in memory; the oldest unused ones go (saved first). */
    private static final int KEEP = 160;
    /** Textures the map draws with, reused for whichever tiles are on screen. */
    public static final int SLOTS = 96;
    /** At most this many tiles read from disk / sent to the GPU per frame. */
    private static final int LOADS_PER_FRAME = 6;
    private static final int UPLOADS_PER_FRAME = 6;
    private static final long SAVE_MS = 30_000L;
    private static final int[] SHADE = {180, 220, 255};
    private static final byte[] MAGIC = {'H', 'W', 'M', '1'};
    private static final int[][] SPIRAL = spiral(RADIUS);

    /** One tile: the map colour of every column (as {@link Platform#surface} gives it) and its height. */
    public static final class Tile {
        public final int tx;
        public final int tz;
        final int[] low = new int[TILE * TILE];
        final short[] height = new short[TILE * TILE];
        int[] pixels;
        boolean pixelsDirty = true;
        boolean textureDirty = true;
        boolean unsaved;
        boolean empty = true;
        long used;

        Tile(int tx, int tz) {
            this.tx = tx;
            this.tz = tz;
            java.util.Arrays.fill(low, UNKNOWN);
        }

        /** Whether anything in this tile was ever seen. */
        public boolean known() {
            return !empty;
        }
    }

    private static Path root;
    private static boolean remember = true;
    private static String area = "";
    private static Path areaDir;
    private static final Map<Long, Tile> tiles = new LinkedHashMap<>(64, 0.75f, true);
    /** Tiles that have no file (so the disk is not asked again). */
    private static final java.util.Set<Long> missing = new java.util.HashSet<>();
    private static final Map<Long, Long> scanned = new HashMap<>();
    /** Nothing round the player's chunk is to be read before this. */
    private static long quietUntil, quietAt;
    private static int cursor;
    private static long lastSave;
    private static int loadsLeft;
    private static int uploadsLeft;
    // texture slots: which tile each one shows and when it was last drawn
    private static final long[] slotTile = new long[SLOTS];
    private static final long[] slotUsed = new long[SLOTS];
    private static final Map<Long, Integer> tileSlot = new HashMap<>();
    private static final ExecutorService WRITER = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "Hammer world map");
        t.setDaemon(true);
        return t;
    });

    static {
        java.util.Arrays.fill(slotTile, Long.MIN_VALUE);
    }

    private WorldMap() {
    }

    /** The Nether under its roof as {@link CaveSight} sees it, and the folder of the versions that looked into the rock. */
    private static final String CAVES = "_caves", OLD_CAVES = "_cave";

    public static void init(Path configDir) {
        Path at = root = configDir.resolve("hammerclient").resolve("worldmap");
        WRITER.execute(() -> dropOldCaves(at));
    }

    /**
     * Older versions painted the Nether at the player's height also inside the rock (ancient debris, closed lava, caves
     * nobody had found) and saved it: those pieces go away, for every world and server.
     */
    static void dropOldCaves(Path root) {
        if (!Files.isDirectory(root)) return;
        try (java.nio.file.DirectoryStream<Path> worlds = Files.newDirectoryStream(root)) {
            for (Path world : worlds) {
                Path old = world.resolve(folder("minecraft:the_nether" + OLD_CAVES));
                if (!Files.isDirectory(old)) continue;
                try (java.nio.file.DirectoryStream<Path> tiles = Files.newDirectoryStream(old)) {
                    for (Path tile : tiles) Files.deleteIfExists(tile);
                }
                Files.deleteIfExists(old);
            }
        } catch (IOException | RuntimeException e) {
            Log.warn("Nie udało się usunąć starych kawałków mapy Netheru", e); // (they are never read again anyway)
        }
    }

    /** Whether explored land is kept on disk (the module's setting). */
    public static void remember(boolean on) {
        remember = on;
    }

    private static long key(int tx, int tz) {
        return ((long) tx << 32) | (tz & 0xFFFFFFFFL);
    }

    /** Which world / dimension is shown: changing it saves and forgets the tiles of the one before. */
    private static boolean area(Game g, boolean cave) {
        String world = g.worldKey();
        String dim = g.dimension();
        if (world.isEmpty() || dim.isEmpty()) return false;
        String a = world + "|" + dim + (cave ? "|cave" : "");
        if (a.equals(area)) return true;
        flush();
        tiles.clear();
        missing.clear();
        scanned.clear();
        tileSlot.clear();
        java.util.Arrays.fill(slotTile, Long.MIN_VALUE);
        cursor = 0;
        area = a;
        areaDir = root == null ? null : root.resolve(folder(world)).resolve(folder(dim + (cave ? CAVES : "")));
        return true;
    }

    /** A folder name for a world or dimension: readable letters and a short hash, so two names never share one. */
    static String folder(String name) {
        String safe = name.replaceAll("[^A-Za-z0-9._-]", "_");
        if (safe.length() > 40) safe = safe.substring(0, 40);
        try {
            byte[] h = MessageDigest.getInstance("SHA-1").digest(name.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(safe).append('-');
            for (int i = 0; i < 4; i++) sb.append(String.format("%02x", h[i]));
            return sb.toString();
        } catch (Exception e) {
            return safe;
        }
    }

    /** Called every frame in a world: reads some of the chunks around the player into the map. */
    public static void frame(Platform p, boolean caves) {
        budget();
        Game g = p.game();
        boolean cave = caves && "minecraft:the_nether".equals(g.dimension());
        if (!area(g, cave)) return;
        if (cave) CaveSight.shared().look(p, g.worldKey() + "|" + g.dimension(), g.x(), g.y(), g.z());
        int pcx = (int) Math.floor(g.x()) >> 4;
        int pcz = (int) Math.floor(g.z()) >> 4;
        long now = System.currentTimeMillis();
        long at = key(pcx, pcz);
        boolean rest = now < quietUntil && at == quietAt && !scanned.isEmpty();
        boolean read = false;
        long start = System.nanoTime();
        for (int n = 0; n < SPIRAL.length && !rest; n++) {
            int[] o = SPIRAL[cursor];
            cursor = (cursor + 1) % SPIRAL.length;
            int cx = pcx + o[0];
            int cz = pcz + o[1];
            long ck = key(cx, cz);
            Long last = scanned.get(ck);
            if (last != null && now - last < 0) continue;
            read = true;
            int state = scanChunk(p, cx, cz, cave);
            scanned.put(ck, now + (cave ? CAVE_MS : state < 0 ? RETRY_MS : RESCAN_MS));
            if (System.nanoTime() - start > pl.hammershop.client.Hammer.stats().share(BUDGET_NS)) break;
        }
        if (!rest && !read) {
            quietUntil = now + 250; // all of it is known: looked through again a moment later, not with every frame
            quietAt = at;
        }
        if (scanned.size() > 20_000) scanned.clear();
        if (now - lastSave > SAVE_MS) {
            lastSave = now;
            flush();
        }
    }

    /** A new frame: a few more tiles may be read from disk and sent to the GPU (the map screen calls it too). */
    public static void budget() {
        loadsLeft = LOADS_PER_FRAME;
        uploadsLeft = UPLOADS_PER_FRAME;
    }

    /** What is seen at column (x, z); {@link Long#MIN_VALUE}: nothing (new). */
    private static long sample(Platform p, int x, int z, boolean cave) {
        return cave ? CaveSight.shared().ground(x, z) : p.surface(x, z);
    }

    /** Reads one chunk; -1 when it is not loaded (or nothing in it was found under the roof). */
    private static int scanChunk(Platform p, int cx, int cz, boolean cave) {
        int bx = cx << 4;
        int bz = cz << 4;
        if (cave) {
            boolean any = false;
            for (int i = 0; i < 256 && !any; i++) any = sample(p, bx + (i & 15), bz + (i >> 4), true) != Long.MIN_VALUE;
            if (!any) return -1;
        } else if (p.surface(bx, bz) == Long.MIN_VALUE) return -1;
        Tile t = tile(Math.floorDiv(bx, TILE), Math.floorDiv(bz, TILE), true);
        if (t == null) return 0;
        int lx0 = Math.floorMod(bx, TILE);
        int lz0 = Math.floorMod(bz, TILE);
        boolean changed = false;
        for (int z = 0; z < 16; z++) {
            for (int x = 0; x < 16; x++) {
                long sample = sample(p, bx + x, bz + z, cave);
                if (sample == Long.MIN_VALUE) continue; // what was seen there before stays
                int i = (lz0 + z) * TILE + lx0 + x;
                int l = (int) sample;
                short h = (short) Math.max(Short.MIN_VALUE, Math.min(Short.MAX_VALUE, (int) (sample >> 32)));
                if (l != t.low[i] || h != t.height[i]) {
                    t.low[i] = l;
                    t.height[i] = h;
                    changed = true;
                }
            }
        }
        if (changed) {
            t.empty = false;
            t.unsaved = true;
            t.pixelsDirty = true;
            t.textureDirty = true;
            Tile south = tiles.get(key(t.tx, t.tz + 1)); // its top row is shaded by this tile's bottom row
            if (south != null && lz0 + 16 == TILE) {
                south.pixelsDirty = true;
                south.textureDirty = true;
            }
        }
        return 1;
    }

    /**
     * The tile at (tx, tz): from memory, else from disk (a few per frame), else a new empty one when `create`. Null when
     * there is nothing (yet).
     */
    public static Tile tile(int tx, int tz, boolean create) {
        long k = key(tx, tz);
        Tile t = tiles.get(k);
        if (t != null) {
            t.used = System.currentTimeMillis();
            return t;
        }
        if (!missing.contains(k) && remember && areaDir != null) {
            if (!create && loadsLeft <= 0) return null;
            loadsLeft--;
            t = read(tx, tz);
            if (t == null) missing.add(k);
        }
        if (t == null && create) t = new Tile(tx, tz);
        if (t == null) return null;
        t.used = System.currentTimeMillis();
        tiles.put(k, t);
        trim();
        return t;
    }

    private static void trim() {
        if (tiles.size() <= KEEP) return;
        Iterator<Map.Entry<Long, Tile>> it = tiles.entrySet().iterator();
        while (tiles.size() > KEEP && it.hasNext()) {
            Tile t = it.next().getValue(); // the least recently used first
            if (t.unsaved) save(t);
            it.remove();
        }
    }

    /**
     * The texture showing this tile (one of {@link #SLOTS} reused names), uploaded when it changed; null when no slot
     * could be had this frame. `now` marks the slot as in use.
     */
    public static String texture(Platform p, Tile t, long frame) {
        long k = key(t.tx, t.tz);
        Integer slot = tileSlot.get(k);
        if (slot == null) {
            if (uploadsLeft <= 0) return null;
            int oldest = 0;
            for (int i = 1; i < SLOTS; i++) if (slotUsed[i] < slotUsed[oldest]) oldest = i;
            if (slotUsed[oldest] == frame) return null; // every slot is on screen already
            if (slotTile[oldest] != Long.MIN_VALUE) tileSlot.remove(slotTile[oldest]);
            slot = oldest;
            slotTile[slot] = k;
            tileSlot.put(k, slot);
            t.textureDirty = true;
        }
        slotUsed[slot] = frame;
        String name = "worldmap_" + slot;
        if (t.textureDirty) {
            if (uploadsLeft <= 0 && t.pixels != null) return name; // shows the older picture one more frame
            uploadsLeft--;
            if (!p.setImage(name, pixels(t), TILE, TILE)) return null;
            t.textureDirty = false;
        }
        return name;
    }

    /** The tile's picture, shaded like a game map (ARGB, transparent where nothing is known). */
    static int[] pixels(Tile t) {
        if (t.pixels == null) t.pixels = new int[TILE * TILE];
        if (!t.pixelsDirty) return t.pixels;
        Tile north = tiles.get(key(t.tx, t.tz - 1));
        for (int z = 0; z < TILE; z++) {
            for (int x = 0; x < TILE; x++) {
                int i = z * TILE + x;
                int northH;
                if (z > 0) northH = t.low[i - TILE] != UNKNOWN ? t.height[i - TILE] : t.height[i];
                else northH = north != null && north.low[(TILE - 1) * TILE + x] != UNKNOWN ? north.height[(TILE - 1) * TILE + x] : t.height[i];
                t.pixels[i] = pixel(t.low[i], t.height[i], northH, (t.tx * TILE + x + t.tz * TILE + z) & 1);
            }
        }
        t.pixelsDirty = false;
        return t.pixels;
    }

    /** One column as a game map paints it (the same rules as the minimap). */
    static int pixel(int l, int height, int northHeight, int odd) {
        if (l == UNKNOWN) return 0;
        int rgb = l & 0xFFFFFF;
        boolean water = (l >>> 24 & 1) != 0;
        if (rgb == 0 && !water) return 0;
        int shade;
        if (water) {
            double d = (l >>> 25 & 63) * 0.1 + odd * 0.2;
            shade = d < 0.5 ? 2 : d > 0.9 ? 0 : 1;
        } else {
            double d = (height - northHeight) * 0.8 + (odd - 0.5) * 0.4;
            shade = d > 0.6 ? 2 : d < -0.6 ? 0 : 1;
        }
        int m = SHADE[shade];
        return 0xFF000000 | ((rgb >> 16 & 0xFF) * m / 255) << 16 | ((rgb >> 8 & 0xFF) * m / 255) << 8 | (rgb & 0xFF) * m / 255;
    }

    /** The height of the ground at (x, z) as the map knows it, or {@link Integer#MIN_VALUE}. */
    public static int heightAt(int x, int z) {
        Tile t = tiles.get(key(Math.floorDiv(x, TILE), Math.floorDiv(z, TILE)));
        if (t == null) return Integer.MIN_VALUE;
        int i = Math.floorMod(z, TILE) * TILE + Math.floorMod(x, TILE);
        return t.low[i] == UNKNOWN ? Integer.MIN_VALUE : t.height[i];
    }

    // ───────────── disk ─────────────

    /** Saves every changed tile: only copied here, packed and written in the background (packing sixteen of them took a frame). */
    public static void flush() {
        for (Tile t : tiles.values()) if (t.unsaved) save(t);
    }

    private static void save(Tile t) {
        t.unsaved = false;
        if (!remember || areaDir == null || t.empty) return;
        int[] low = t.low.clone();
        short[] height = t.height.clone();
        Path dir = areaDir;
        Path file = dir.resolve(t.tx + "_" + t.tz + ".bin");
        missing.remove(key(t.tx, t.tz));
        WRITER.execute(() -> {
            try {
                Files.createDirectories(dir);
                Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
                Files.write(tmp, encode(low, height));
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            } catch (IOException e) {
                Log.warn("Nie udało się zapisać kawałka mapy świata", e);
            }
        });
    }

    private static Tile read(int tx, int tz) {
        Path file = areaDir.resolve(tx + "_" + tz + ".bin");
        try {
            if (!Files.exists(file)) return null;
            return decode(Files.readAllBytes(file), tx, tz);
        } catch (IOException | RuntimeException e) {
            Log.warn("Kawałek mapy świata jest uszkodzony – rysuję go od nowa", e);
            return null;
        }
    }

    static byte[] encode(int[] low, short[] height) {
        ByteBuffer raw = ByteBuffer.allocate(TILE * TILE * 6);
        for (int v : low) raw.putInt(v);
        for (short h : height) raw.putShort(h);
        Deflater d = new Deflater(Deflater.BEST_SPEED);
        d.setInput(raw.array());
        d.finish();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(MAGIC);
        byte[] buf = new byte[16384];
        while (!d.finished()) out.write(buf, 0, d.deflate(buf));
        d.end();
        return out.toByteArray();
    }

    static Tile decode(byte[] data, int tx, int tz) {
        if (data.length < 4 || data[0] != MAGIC[0] || data[1] != MAGIC[1] || data[2] != MAGIC[2] || data[3] != MAGIC[3]) return null;
        Inflater inf = new Inflater();
        inf.setInput(data, 4, data.length - 4);
        byte[] raw = new byte[TILE * TILE * 6];
        try {
            int n = 0;
            while (n < raw.length && !inf.finished()) {
                int r = inf.inflate(raw, n, raw.length - n);
                if (r == 0 && (inf.needsInput() || inf.needsDictionary())) break;
                n += r;
            }
            if (n != raw.length) return null;
        } catch (DataFormatException e) {
            return null;
        } finally {
            inf.end();
        }
        ByteBuffer b = ByteBuffer.wrap(raw);
        Tile t = new Tile(tx, tz);
        boolean any = false;
        for (int i = 0; i < t.low.length; i++) {
            t.low[i] = b.getInt();
            if (t.low[i] != UNKNOWN) any = true;
        }
        for (int i = 0; i < t.height.length; i++) t.height[i] = b.getShort();
        t.empty = !any;
        return t;
    }

    /** Chunk offsets around (0, 0), nearest first, out to `r` chunks. */
    static int[][] spiral(int r) {
        List<int[]> out = new ArrayList<>();
        for (int x = -r; x <= r; x++) for (int z = -r; z <= r; z++) if (x * x + z * z <= r * r) out.add(new int[] {x, z});
        out.sort(java.util.Comparator.comparingInt(o -> o[0] * o[0] + o[1] * o[1]));
        return out.toArray(new int[0][]);
    }

    /** Called when the game closes: everything changed goes to disk. */
    public static void shutdown() {
        flush();
        WRITER.shutdown();
        try {
            WRITER.awaitTermination(3, java.util.concurrent.TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
